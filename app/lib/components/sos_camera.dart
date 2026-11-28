
import 'package:flutter/material.dart';
import 'package:flutter_webrtc/flutter_webrtc.dart';
import 'package:firebase_database/firebase_database.dart';
import '../../core/app_colors.dart';
import '../../core/app_fonts.dart';

class SOSCamera extends StatefulWidget {
  final String userId;
  final bool isActive;
  final VoidCallback onClose;

  const SOSCamera({
    super.key,
    required this.userId,
    required this.isActive,
    required this.onClose,
  });

  @override
  State<SOSCamera> createState() => _SOSCameraState();
}

class _SOSCameraState extends State<SOSCamera> {
  final RTCVideoRenderer _localRenderer = RTCVideoRenderer();
  RTCPeerConnection? _peerConnection;
  MediaStream? _localStream;

  final _db = FirebaseDatabase.instance.ref();

  @override
  void initState() {
    super.initState();
    _initRenderer();
    if (widget.isActive) {
      _startWebRTC();
    }
  }

  @override
  void didUpdateWidget(SOSCamera oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (widget.isActive && !oldWidget.isActive) {
      _startWebRTC();
    } else if (!widget.isActive && oldWidget.isActive) {
      _stopWebRTC();
    }
  }

  Future<void> _initRenderer() async {
    await _localRenderer.initialize();
  }

  Future<void> _startWebRTC() async {
    // 1. Signal active
    await _db.child('users/${widget.userId}/sosCamera').set({'active': true});

    // 2. Get Media
    final Map<String, dynamic> mediaConstraints = {
      'audio': true,
      'video': {
        'facingMode': 'user',
      }
    };
    
    try {
      _localStream = await navigator.mediaDevices.getUserMedia(mediaConstraints);
      _localRenderer.srcObject = _localStream;
      if (mounted) setState(() {});
    } catch (e) {
      debugPrint('Failed to get user media: $e');
      return;
    }

    // 3. Clear old signaling
    await _db.child('users/${widget.userId}/webrtc').remove();

    // 4. Create Peer Connection
    final configuration = {
      'iceServers': [
        {'urls': 'stun:stun.l.google.com:19302'},
        {'urls': 'stun:stun1.l.google.com:19302'},
      ]
    };
    
    _peerConnection = await createPeerConnection(configuration);

    _localStream?.getTracks().forEach((track) {
      _peerConnection?.addTrack(track, _localStream!);
    });

    _peerConnection?.onIceCandidate = (RTCIceCandidate candidate) {
      _db.child('users/${widget.userId}/webrtc/offerCandidates').push().set({
        'candidate': candidate.candidate,
        'sdpMid': candidate.sdpMid,
        'sdpMLineIndex': candidate.sdpMLineIndex,
      });
    };

    // 5. Create Offer
    final offer = await _peerConnection?.createOffer();
    await _peerConnection?.setLocalDescription(offer!);

    await _db.child('users/${widget.userId}/webrtc/offer').set({
      'type': offer!.type,
      'sdp': offer.sdp,
    });

    // 6. Listen for Answer
    _db.child('users/${widget.userId}/webrtc/answer').onValue.listen((event) async {
      final snap = event.snapshot;
      if (!snap.exists) return;
      
      final data = Map<String, dynamic>.from(snap.value as Map);
      final answer = RTCSessionDescription(data['sdp'], data['type']);
      await _peerConnection?.setRemoteDescription(answer);
    });

    // 7. Listen for Answer ICE candidates
    _db.child('users/${widget.userId}/webrtc/answerCandidates').onChildAdded.listen((event) {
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

  Future<void> _stopWebRTC() async {
    await _db.child('users/${widget.userId}/sosCamera').set({'active': false});
    await _db.child('users/${widget.userId}/webrtc').remove();

    _localStream?.getTracks().forEach((track) => track.stop());
    _localStream?.dispose();
    _localStream = null;

    _peerConnection?.close();
    _peerConnection = null;

    _localRenderer.srcObject = null;
    if (mounted) setState(() {});
  }

  @override
  void dispose() {
    _stopWebRTC();
    _localRenderer.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    if (!widget.isActive) return const SizedBox.shrink();

    return Material(
      color: Colors.black87,
      child: SafeArea(
        child: Column(
          children: [
            Padding(
              padding: const EdgeInsets.all(16),
              child: Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Row(
                    children: [
                      const Icon(Icons.emergency, color: AppColors.alertRed),
                      const SizedBox(width: 8),
                      Text('SOS VIDEO STREAMING', style: AppFonts.heading(color: AppColors.alertRed, size: 20)),
                    ],
                  ),
                  IconButton(
                    icon: const Icon(Icons.close, color: Colors.white),
                    onPressed: widget.onClose,
                  ),
                ],
              ),
            ),
            
            Expanded(
              child: Container(
                margin: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
                clipBehavior: Clip.antiAlias,
                decoration: BoxDecoration(
                  color: Colors.black,
                  borderRadius: BorderRadius.circular(24),
                  border: Border.all(color: AppColors.alertRed, width: 3),
                ),
                child: _localStream == null
                    ? const Center(child: CircularProgressIndicator(color: AppColors.alertRed))
                    : RTCVideoView(
                        _localRenderer,
                        objectFit: RTCVideoViewObjectFit.RTCVideoViewObjectFitCover,
                        mirror: true,
                      ),
              ),
            ),
            
            Padding(
              padding: const EdgeInsets.all(24),
              child: ElevatedButton.icon(
                style: ElevatedButton.styleFrom(
                  backgroundColor: AppColors.alertRed,
                  foregroundColor: Colors.white,
                  padding: const EdgeInsets.symmetric(horizontal: 32, vertical: 16),
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(30)),
                ),
                icon: const Icon(Icons.stop_circle_rounded),
                label: const Text('END EMERGENCY STREAM', style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold)),
                onPressed: widget.onClose,
              ),
            )
          ],
        ),
      ),
    );
  }
}
