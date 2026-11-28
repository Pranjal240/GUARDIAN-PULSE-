import 'package:image_picker/image_picker.dart';
import 'api_service.dart';

/// ══════════════════════════════════════════════════
/// Guardian Pulse — Media Service
/// R2 upload via /upload-media endpoint
/// ══════════════════════════════════════════════════
class MediaService {
  MediaService._();
  static final MediaService instance = MediaService._();

  final _picker = ImagePicker();

  /// Pick image from gallery
  Future<XFile?> pickFromGallery() async {
    return _picker.pickImage(source: ImageSource.gallery, imageQuality: 80);
  }

  /// Pick image from camera
  Future<XFile?> pickFromCamera() async {
    return _picker.pickImage(source: ImageSource.camera, imageQuality: 80);
  }

  /// Upload file to R2 and return public URL
  Future<String?> uploadFile(XFile file, {String type = 'chat'}) async {
    try {
      final result = await ApiService.uploadMedia(file, type: type);
      return result['publicUrl'] as String?;
    } catch (e) {
      return null;
    }
  }
}
