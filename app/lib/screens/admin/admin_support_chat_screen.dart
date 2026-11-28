import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/app_colors.dart';
import '../../core/app_fonts.dart';
import '../../providers/chat_provider.dart';
import '../../services/database_service.dart';
import 'package:timeago/timeago.dart' as timeago;
import '../../components/sos_camera_viewer.dart';

class AdminSupportChatScreen extends ConsumerStatefulWidget {
  const AdminSupportChatScreen({super.key});

  @override
  ConsumerState<AdminSupportChatScreen> createState() =>
      _AdminSupportChatScreenState();
}

class _AdminSupportChatScreenState
    extends ConsumerState<AdminSupportChatScreen> {
  String? _selectedUserId;
  final _msgCtrl = TextEditingController();
  final _scrollCtrl = ScrollController();

  @override
  void dispose() {
    _msgCtrl.dispose();
    _scrollCtrl.dispose();
    super.dispose();
  }

  Future<void> _sendReply(String text) async {
    if (text.trim().isEmpty || _selectedUserId == null) return;
    _msgCtrl.clear();

    await DatabaseService.instance.sendChatMessage({
      'userId': _selectedUserId,
      'message': text.trim(),
      'sender': 'admin',
      'senderName': 'Dr. Admin',
      'tab': 'support',
    });
  }

  @override
  Widget build(BuildContext context) {
    final chatUsers = ref.watch(chatUsersProvider);
    final width = MediaQuery.of(context).size.width;
    final isWide = width > 700;

    return Scaffold(
      backgroundColor: AppColors.bgPrimary,
      appBar: AppBar(
        title: const Text('Support Chat'),
        automaticallyImplyLeading: false,
      ),
      body: isWide
          ? Row(
              children: [
                SizedBox(
                  width: 280,
                  child: _UserList(
                    users: chatUsers,
                    selectedId: _selectedUserId,
                    onSelect: (id) =>
                        setState(() => _selectedUserId = id),
                  ),
                ),
                VerticalDivider(
                  width: 1,
                  color: AppColors.oliveMid.withValues(alpha: 0.3),
                ),
                Expanded(
                  child: _selectedUserId != null
                      ? _ChatView(
                          userId: _selectedUserId!,
                          msgCtrl: _msgCtrl,
                          scrollCtrl: _scrollCtrl,
                          onSend: _sendReply,
                        )
                      : Center(
                          child: Text(
                            'Select a conversation',
                            style: AppFonts.body(
                                color: AppColors.textMuted),
                          ),
                        ),
                ),
              ],
            )
          : _selectedUserId != null
              ? PopScope(
                  canPop: false,
                  onPopInvokedWithResult: (didPop, _) {
                    if (!didPop) {
                      setState(() => _selectedUserId = null);
                    }
                  },
                  child: _ChatView(
                    userId: _selectedUserId!,
                    msgCtrl: _msgCtrl,
                    scrollCtrl: _scrollCtrl,
                    onSend: _sendReply,
                    showBack: true,
                    onBack: () =>
                        setState(() => _selectedUserId = null),
                  ),
                )
              : _UserList(
                  users: chatUsers,
                  selectedId: null,
                  onSelect: (id) =>
                      setState(() => _selectedUserId = id),
                ),
    );
  }
}

class _UserList extends StatelessWidget {
  final List<ChatUser> users;
  final String? selectedId;
  final ValueChanged<String> onSelect;

  const _UserList({
    required this.users,
    required this.selectedId,
    required this.onSelect,
  });

  @override
  Widget build(BuildContext context) {
    if (users.isEmpty) {
      return Center(
        child: Text('No conversations',
            style: AppFonts.body(color: AppColors.textMuted)),
      );
    }

    return ListView.builder(
      itemCount: users.length,
      itemBuilder: (_, i) {
        final user = users[i];
        final isSelected = user.userId == selectedId;

        return Container(
          color: isSelected
              ? AppColors.oliveHigh.withValues(alpha: 0.2)
              : null,
          child: ListTile(
            leading: CircleAvatar(
              backgroundColor: AppColors.oliveHigh,
              child: Text(
                user.userId.isNotEmpty
                    ? user.userId[0].toUpperCase()
                    : '?',
                style: AppFonts.label(color: AppColors.accentBeige),
              ),
            ),
            title: Text(
              user.senderName ?? user.userId,
              style: AppFonts.body(
                weight: user.needsSupport
                    ? FontWeight.bold
                    : FontWeight.normal,
              ),
              overflow: TextOverflow.ellipsis,
            ),
            subtitle: Text(
              user.lastMessage,
              style: AppFonts.bodySmall(),
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
            ),
            trailing: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                Text(
                  timeago.format(
                    DateTime.fromMillisecondsSinceEpoch(
                        user.lastTimestamp),
                  ),
                  style: AppFonts.bodyMuted(),
                ),
                if (user.needsSupport)
                  Container(
                    margin: const EdgeInsets.only(top: 4),
                    width: 8,
                    height: 8,
                    decoration: const BoxDecoration(
                      shape: BoxShape.circle,
                      color: AppColors.warnAmber,
                    ),
                  ),
              ],
            ),
            onTap: () => onSelect(user.userId),
          ),
        );
      },
    );
  }
}

class _ChatView extends ConsumerWidget {
  final String userId;
  final TextEditingController msgCtrl;
  final ScrollController scrollCtrl;
  final ValueChanged<String> onSend;
  final bool showBack;
  final VoidCallback? onBack;

  const _ChatView({
    required this.userId,
    required this.msgCtrl,
    required this.scrollCtrl,
    required this.onSend,
    this.showBack = false,
    this.onBack,
  });

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final messagesAsync = ref.watch(chatMessagesProvider(userId));

    return Column(
      children: [
        if (showBack)
          Container(
            padding: const EdgeInsets.all(8),
            child: Row(
              children: [
                IconButton(
                  icon: const Icon(Icons.arrow_back),
                  onPressed: onBack,
                ),
                Text(userId,
                    style: AppFonts.body(weight: FontWeight.w600)),
              ],
            ),
          ),
        SOSCameraViewer(userId: userId),
        const SizedBox(height: 8),
        Expanded(
          child: messagesAsync.when(
            loading: () => const Center(
              child: CircularProgressIndicator(
                valueColor:
                    AlwaysStoppedAnimation(AppColors.accentBeige),
              ),
            ),
            error: (e, _) => Center(child: Text('Error: $e')),
            data: (messages) {
              final supportMsgs = messages
                  .where((m) =>
                      m['tab'] == 'support' || m['sender'] == 'admin')
                  .toList();

              return ListView.builder(
                controller: scrollCtrl,
                padding: const EdgeInsets.all(16.0),
                itemCount: supportMsgs.length,
                itemBuilder: (_, i) {
                  final msg = supportMsgs[i];
                  final isAdmin = msg['sender'] == 'admin';
                  final text = msg['message'] as String? ?? '';
                  final ts = msg['timestamp'] as int?;

                  return Align(
                    alignment: isAdmin
                        ? Alignment.centerRight
                        : Alignment.centerLeft,
                    child: Container(
                      margin: const EdgeInsets.symmetric(vertical: 4),
                      constraints: BoxConstraints(
                        maxWidth:
                            MediaQuery.of(context).size.width * 0.7,
                      ),
                      padding: const EdgeInsets.symmetric(
                          horizontal: 14, vertical: 10),
                      decoration: BoxDecoration(
                        color: isAdmin
                            ? AppColors.accentBeige.withValues(alpha: 0.2)
                            : AppColors.bgCard,
                        borderRadius: BorderRadius.only(
                          topLeft: const Radius.circular(16),
                          topRight: const Radius.circular(16),
                          bottomLeft: isAdmin
                              ? const Radius.circular(16)
                              : Radius.zero,
                          bottomRight: isAdmin
                              ? Radius.zero
                              : const Radius.circular(16),
                        ),
                        border: Border.all(
                          color: AppColors.oliveMid.withValues(alpha: 0.2),
                        ),
                      ),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(text,
                              style: AppFonts.body(size: 14)),
                          if (ts != null)
                            Padding(
                              padding:
                                  const EdgeInsets.only(top: 4),
                              child: Text(
                                timeago.format(DateTime
                                    .fromMillisecondsSinceEpoch(
                                        ts)),
                                style: AppFonts.bodyMuted(),
                              ),
                            ),
                        ],
                      ),
                    ),
                  );
                },
              );
            },
          ),
        ),

        // Reply bar
        Container(
          padding: const EdgeInsets.all(8),
          decoration: BoxDecoration(
            color: AppColors.bgNav,
            border: Border(
              top: BorderSide(
                  color: AppColors.oliveMid.withValues(alpha: 0.3)),
            ),
          ),
          child: SafeArea(
            top: false,
            child: Row(
              children: [
                Expanded(
                  child: TextField(
                    controller: msgCtrl,
                    style: const TextStyle(color: AppColors.textPrimary),
                    decoration: const InputDecoration(
                      hintText: 'Reply as admin...',
                      border: InputBorder.none,
                      contentPadding:
                          EdgeInsets.symmetric(horizontal: 12),
                    ),
                    onSubmitted: onSend,
                  ),
                ),
                IconButton(
                  icon: const Icon(Icons.send_rounded,
                      color: AppColors.accentBeige),
                  onPressed: () => onSend(msgCtrl.text),
                ),
              ],
            ),
          ),
        ),
      ],
    );
  }
}
