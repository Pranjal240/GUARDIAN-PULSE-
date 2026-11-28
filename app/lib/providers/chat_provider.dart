import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../services/database_service.dart';

/// ══════════════════════════════════════════════════
/// Guardian Pulse — Chat Providers
/// Single consolidated Firebase listener
/// ══════════════════════════════════════════════════

/// Chat messages for specific user
final chatMessagesProvider =
    StreamProvider.family<List<Map<String, dynamic>>, String>(
  (ref, userId) => DatabaseService.instance.watchChatMessages(userId),
);

/// Admin: All chat messages (single consolidated listener)
final allChatMessagesProvider =
    StreamProvider<List<Map<String, dynamic>>>(
  (ref) => DatabaseService.instance.watchAllChatMessages(),
);

/// Admin: Unique chat user IDs with latest message
final chatUsersProvider = Provider<List<ChatUser>>((ref) {
  final messages = ref.watch(allChatMessagesProvider);
  return messages.when(
    data: (list) {
      final byUser = <String, ChatUser>{};
      for (final msg in list) {
        final uid = msg['userId'] as String? ?? '';
        if (uid.isEmpty) continue;
        final existing = byUser[uid];
        final ts = (msg['timestamp'] as int?) ?? 0;
        if (existing == null || ts > existing.lastTimestamp) {
          byUser[uid] = ChatUser(
            userId: uid,
            lastMessage: msg['message'] as String? ?? '',
            lastTimestamp: ts,
            needsSupport: msg['needsSupport'] == true,
            senderName: msg['senderName'] as String?,
          );
        }
      }
      final users = byUser.values.toList()
        ..sort((a, b) => b.lastTimestamp.compareTo(a.lastTimestamp));
      return users;
    },
    loading: () => [],
    error: (_, __) => [],
  );
});

class ChatUser {
  final String userId;
  final String lastMessage;
  final int lastTimestamp;
  final bool needsSupport;
  final String? senderName;

  ChatUser({
    required this.userId,
    required this.lastMessage,
    required this.lastTimestamp,
    this.needsSupport = false,
    this.senderName,
  });
}
