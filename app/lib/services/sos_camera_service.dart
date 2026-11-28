import 'dart:async';
import 'dart:convert';
import 'package:camera/camera.dart';
import 'package:flutter/material.dart';
import 'database_service.dart';

/// ══════════════════════════════════════════════════
/// Guardian Pulse — SOS Camera Service
/// Front camera → JPEG → base64 → Firebase every 2s
/// ══════════════════════════════════════════════════
class SosCameraService {
  SosCameraService._();
  static final SosCameraService instance = SosCameraService._();

  CameraController? _controller;
  Timer? _captureTimer;
  bool _isStreaming = false;
  String? _userId;

  bool get isStreaming => _isStreaming;

  /// Start SOS camera stream
  Future<bool> startStream(String userId) async {
    if (_isStreaming) return true;
    _userId = userId;

    try {
      final cameras = await availableCameras();
      final frontCam = cameras.firstWhere(
        (c) => c.lensDirection == CameraLensDirection.front,
        orElse: () => cameras.first,
      );

      _controller = CameraController(
        frontCam,
        ResolutionPreset.low,
        enableAudio: false,
      );

      await _controller!.initialize();
      _isStreaming = true;

      // Capture and send frame every 2 seconds
      _captureTimer = Timer.periodic(
        const Duration(seconds: 2),
        (_) => _captureAndSend(),
      );

      return true;
    } catch (e) {
      debugPrint('[SOS Camera] Failed to start: $e');
      return false;
    }
  }

  /// Stop SOS camera stream
  Future<void> stopStream() async {
    _isStreaming = false;
    _captureTimer?.cancel();
    _captureTimer = null;

    await _controller?.dispose();
    _controller = null;

    if (_userId != null) {
      await DatabaseService.instance.clearSosFrame(_userId!);
    }
    _userId = null;
  }

  Future<void> _captureAndSend() async {
    if (!_isStreaming || _controller == null || _userId == null) return;
    if (!_controller!.value.isInitialized) return;

    try {
      final image = await _controller!.takePicture();
      final bytes = await image.readAsBytes();

      // Compress by encoding to base64 (240x180 quality 35 matches website)
      final base64Frame = base64Encode(bytes);
      await DatabaseService.instance
          .writeSosFrame(_userId!, base64Frame);
    } catch (e) {
      debugPrint('[SOS Camera] Capture error: $e');
    }
  }
}
