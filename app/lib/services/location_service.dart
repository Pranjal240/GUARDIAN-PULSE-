import 'dart:async';
import 'package:geolocator/geolocator.dart';
import 'api_service.dart';

/// ══════════════════════════════════════════════════
/// Guardian Pulse — Location Service
/// GPS tracking during emergency alerts
/// ══════════════════════════════════════════════════
class LocationService {
  LocationService._();
  static final LocationService instance = LocationService._();

  StreamSubscription<Position>? _positionStream;
  String? _currentAlertId;

  Future<bool> requestPermission() async {
    final permission = await Geolocator.checkPermission();
    if (permission == LocationPermission.denied) {
      final result = await Geolocator.requestPermission();
      return result != LocationPermission.denied &&
          result != LocationPermission.deniedForever;
    }
    return permission != LocationPermission.deniedForever;
  }

  Future<Position?> getCurrentPosition() async {
    try {
      final hasPermission = await requestPermission();
      if (!hasPermission) return null;
      return await Geolocator.getCurrentPosition(
        desiredAccuracy: LocationAccuracy.high,
      );
    } catch (_) {
      return null;
    }
  }

  void startTracking(String alertId) {
    _currentAlertId = alertId;
    _positionStream?.cancel();

    _positionStream = Geolocator.getPositionStream(
      locationSettings: const LocationSettings(
        accuracy: LocationAccuracy.high,
        distanceFilter: 10,
      ),
    ).listen((position) {
      if (_currentAlertId != null) {
        ApiService.updateAlertLocation(
          _currentAlertId!,
          position.latitude,
          position.longitude,
        );
      }
    });
  }

  void stopTracking() {
    _positionStream?.cancel();
    _positionStream = null;
    _currentAlertId = null;
  }
}
