
import 'package:flutter/material.dart';
import 'package:flutter_webrtc/flutter_webrtc.dart';
import 'package:firebase_database/firebase_database.dart';
import '../../core/app_colors.dart';
import '../../core/app_fonts.dart';

class SOSCameraViewer extends StatefulWidget {
  final String userId;

  const SOSCameraViewer({super.key, required this.userId});

  @override
  State<SOSCameraViewer> createState() => _SOSCameraViewerState();
}

class _SOSCameraViewerState extends State<SOSCameraViewer> {
  final RTCVideoRenderer _remoteRenderer = RTCVideoRenderer();
  RTCPeerConnection? _peerConnection;
  bool _isLive = false;
  bool _isActive = false;

  final _db = FirebaseDatabase.instance.ref();

  @override
  void initState() {
    super.initState();
    _initRenderer();
    _listenToDeviceActive();
  }

  Future<void> _initRenderer() async {
    await _remoteRenderer.initialize();
  }

  void _listenToDeviceActive() {
    _db.child('users/${widget.userId}/sosCamera/active').onValue.listen((event) {
      if (!mounted) return;
      final val = event.snapshot.value == true;
      setState(() { _isActive = val; });

      if (val) {
        _connectWebRTC();
      } else {
        _cleanupWebRTC();
      }
    });
  }

  Future<void> _connectWebRTC() async {
    _cleanupWebRTC(); // start fresh

    final configuration = {
      'iceServers': [
        {'urls': 'stun:stun.l.google.com:19302'},
        {'urls': 'stun:stun1.l.google.com:19302'},
      ]
    };

    _peerConnection = await createPeerConnection(configuration);

    _peerConnection?.onTrack = (RTCTrackEvent event) {
      if (event.track.kind == 'video') {
        _remoteRenderer.srcObject = event.streams[0];
        setState(() => _isLive = true);
      }
    };

    _peerConnection?.onIceCandidate = (RTCIceCandidate candidate) {
      _db.child('users/${widget.userId}/webrtc/answerCandidates').push().set({
        'candidate': candidate.candidate,
        'sdpMid': candidate.sdpMid,
        'sdpMLineIndex': candidate.sdpMLineIndex,
      });
    };

    // Listen to remote offer
    _db.child('users/${widget.userId}/webrtc/offer').onValue.listen((event) async {
      final snap = event.snapshot;
      if (!snap.exists) return;
      
      final data = Map<String, dynamic>.from(snap.value as Map);
      
      await _peerConnection?.setRemoteDescription(
        RTCSessionDescription(data['sdp'], data['type']),
      );

      final answer = await _peerConnection?.createAnswer();
      await _peerConnection?.setLocalDescription(answer!);

      await _db.child('users/${widget.userId}/webrtc/answer').set({
        'type': answer!.type,
        'sdp': answer.sdp,
      });
    });

    // Listen for remote ICE candidates
    _db.child('users/${widget.userId}/webrtc/offerCandidates').onChildAdded.listen((event) {
      final snap = event.snapshot;
      if (!snap.exists) return;

      final data = Map<String, dynamic>.from(snap.value as Map);
      _peerConnection?.addCandidate(RTCIceCandidate(
        data['candidate'],
        data['sdpMid'],
        data['sdpMLineIndex'],
      ));
    });
  }

  void _cleanupWebRTC() {
    _peerConnection?.close();
    _peerConnection = null;
    if (mounted) setState(() => _isLive = false);
  }

  @override
  void dispose() {
    _cleanupWebRTC();
    _remoteRenderer.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    if (!_isActive) {
      return Container(
        height: 200,
        decoration: BoxDecoration(
          color: AppColors.bgCard,
          border: Border.all(color: AppColors.oliveMid.withValues(alpha: 0.2)),
          borderRadius: BorderRadius.circular(16),
        ),
        child: Center(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              const Icon(Icons.videocam_off_rounded, color: AppColors.textMuted, size: 48),
              const SizedBox(height: 16),
              Text('Camera Offline', style: AppFonts.body(color: AppColors.textMuted)),
            ],
          ),
        ),
      );
    }

    return Container(
      height: 200,
      clipBehavior: Clip.antiAlias,
      decoration: BoxDecoration(
        color: Colors.black,
        border: Border.all(color: AppColors.alertRed, width: 2),
        borderRadius: BorderRadius.circular(16),
        boxShadow: [
          BoxShadow(color: AppColors.alertRed.withValues(alpha: 0.3), blurRadius: 15, spreadRadius: 2),
        ]
      ),
      child: Stack(
        children: [
          if (_isLive)
            RTCVideoView(
              _remoteRenderer,
              objectFit: RTCVideoViewObjectFit.RTCVideoViewObjectFitCover,
            )
          else
            const Center(
              child: CircularProgressIndicator(color: AppColors.alertRed),
            ),
          
          Positioned(
            top: 12,
            left: 12,
            child: Container(
              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
              decoration: BoxDecoration(
                color: AppColors.alertRed,
                borderRadius: BorderRadius.circular(20),
              ),
              child: Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  const Icon(Icons.emergency_rounded, color: Colors.white, size: 14),
                  const SizedBox(width: 6),
                  Text('LIVE SOS', style: AppFonts.label(color: Colors.white)),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}
