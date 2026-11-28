import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:cached_network_image/cached_network_image.dart';
import '../../core/app_colors.dart';
import '../../core/app_constants.dart';
import '../../core/app_fonts.dart';
import '../../services/api_service.dart';
import '../../services/database_service.dart';
import '../../services/media_service.dart';
import '../../providers/chat_provider.dart';
import '../../widgets/image_lightbox.dart';
import 'package:timeago/timeago.dart' as timeago;

class ChatScreen extends ConsumerStatefulWidget {
  final String userId;
  const ChatScreen({super.key, required this.userId});

  @override
  ConsumerState<ChatScreen> createState() => _ChatScreenState();
}

class _ChatScreenState extends ConsumerState<ChatScreen>
    with SingleTickerProviderStateMixin {
  late TabController _tabCtrl;
  final _msgCtrl = TextEditingController();
  final _scrollCtrl = ScrollController();
  bool _sending = false;
  int _activeTab = 0;

  @override
  void initState() {
    super.initState();
    _tabCtrl = TabController(length: 2, vsync: this);
    _tabCtrl.addListener(() {
      setState(() => _activeTab = _tabCtrl.index);
    });
  }

  @override
  void dispose() {
    _tabCtrl.dispose();
    _msgCtrl.dispose();
    _scrollCtrl.dispose();
    super.dispose();
  }

  Future<void> _sendMessage(String text) async {
    if (text.trim().isEmpty || _sending) return;
    setState(() => _sending = true);
    _msgCtrl.clear();

    try {
      // Save user message to Firebase
      await DatabaseService.instance.sendChatMessage({
        'userId': widget.userId,
        'message': text.trim(),
        'sender': 'user',
        'senderName': 'Patient',
        'tab': _activeTab == 0 ? 'ai' : 'support',
      });

      // If AI tab, get AI response
      if (_activeTab == 0) {
        try {
          final response = await ApiService.sendChatMessage(
            widget.userId,
            text.trim(),
          );
          final aiMessage = response['response'] as String? ??
              response['message'] as String? ??
              'I apologize, I could not process that request.';

          await DatabaseService.instance.sendChatMessage({
            'userId': widget.userId,
            'message': aiMessage,
            'sender': 'ai',
            'senderName': 'Guardian AI',
            'tab': 'ai',
          });
        } catch (_) {
          // AI response failed, message still stored
        }
      }

      _scrollToBottom();
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            content: Text('Failed to send message'),
            backgroundColor: AppColors.alertRed,
          ),
        );
      }
    } finally {
      if (mounted) setState(() => _sending = false);
    }
  }

  Future<void> _sendImage() async {
    final file = await MediaService.instance.pickFromGallery();
    if (file == null) return;

    setState(() => _sending = true);
    try {
      final url = await MediaService.instance.uploadFile(file);
      if (url != null) {
        await DatabaseService.instance.sendChatMessage({
          'userId': widget.userId,
          'message': '[Image]',
          'mediaUrl': url,
          'sender': 'user',
          'senderName': 'Patient',
          'tab': _activeTab == 0 ? 'ai' : 'support',
        });
      }
    } catch (_) {}
    if (mounted) setState(() => _sending = false);
  }

  void _scrollToBottom() {
    Future.delayed(const Duration(milliseconds: 300), () {
      if (_scrollCtrl.hasClients) {
        _scrollCtrl.animateTo(
          _scrollCtrl.position.maxScrollExtent,
          duration: const Duration(milliseconds: 300),
          curve: Curves.easeOut,
        );
      }
    });
  }

  @override
  Widget build(BuildContext context) {
    final messagesAsync = ref.watch(chatMessagesProvider(widget.userId));

    return Scaffold(
      backgroundColor: AppColors.bgPrimary,
      appBar: AppBar(
        title: const Text('Chat'),
        automaticallyImplyLeading: false,
        bottom: TabBar(
          controller: _tabCtrl,
          tabs: const [
            Tab(text: '🤖 AI Assistant'),
            Tab(text: '🩺 Live Support'),
          ],
        ),
        actions: [
          IconButton(
            icon: const Icon(Icons.delete_outline),
            tooltip: 'Clear Chat',
            onPressed: () async {
              final confirm = await showDialog<bool>(
                context: context,
                builder: (ctx) => AlertDialog(
                  backgroundColor: AppColors.bgModal,
                  title: Text('Clear Chat?',
                      style: AppFonts.heading()),
                  content: Text(
                    'This will delete all messages.',
                    style: AppFonts.body(color: AppColors.textSecond),
                  ),
                  actions: [
                    TextButton(
                      onPressed: () => Navigator.pop(ctx, false),
                      child: const Text('Cancel'),
                    ),
                    TextButton(
                      onPressed: () => Navigator.pop(ctx, true),
                      child: const Text('Clear'),
                    ),
                  ],
                ),
              );
              if (confirm == true) {
                await DatabaseService.instance
                    .clearChat(widget.userId);
              }
            },
          ),
        ],
      ),
      body: Column(
        children: [
          // Messages list
          Expanded(
            child: messagesAsync.when(
              loading: () => const Center(
                child: CircularProgressIndicator(
                  valueColor: AlwaysStoppedAnimation(
                      AppColors.accentBeige),
                ),
              ),
              error: (e, _) => Center(
                child: Text('Error loading messages',
                    style: AppFonts.body(color: AppColors.alertRed)),
              ),
              data: (messages) {
                final filtered = messages
                    .where((m) {
                      final tab = m['tab'] as String? ?? 'ai';
                      return _activeTab == 0
                          ? tab == 'ai'
                          : tab == 'support';
                    })
                    .toList();

                if (filtered.isEmpty) {
                  return Center(
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Icon(
                          _activeTab == 0
                              ? Icons.smart_toy_rounded
                              : Icons.headset_mic_rounded,
                          size: 48,
                          color: AppColors.textMuted,
                        ),
                        const SizedBox(height: 12),
                        Text(
                          _activeTab == 0
                              ? 'Ask Guardian AI anything about your health'
                              : 'Chat with live support',
                          style:
                              AppFonts.body(color: AppColors.textMuted),
                        ),
                      ],
                    ),
                  );
                }

                WidgetsBinding.instance.addPostFrameCallback(
                    (_) => _scrollToBottom());

                return ListView.builder(
                  controller: _scrollCtrl,
                  padding: const EdgeInsets.all(kPadSm),
                  itemCount: filtered.length,
                  itemBuilder: (_, i) =>
                      _ChatBubble(message: filtered[i]),
                );
              },
            ),
          ),

          // Input bar
          Container(
            padding: const EdgeInsets.symmetric(
                horizontal: 12, vertical: 8),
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
                  IconButton(
                    icon: const Icon(Icons.image_outlined,
                        color: AppColors.accentBeige),
                    onPressed: _sendImage,
                  ),
                  Expanded(
                    child: TextField(
                      controller: _msgCtrl,
                      style: const TextStyle(color: AppColors.textPrimary),
                      decoration: InputDecoration(
                        hintText: _activeTab == 0
                            ? 'Ask Guardian AI...'
                            : 'Message support...',
                        border: InputBorder.none,
                        contentPadding:
                            const EdgeInsets.symmetric(horizontal: 12),
                      ),
                      onSubmitted: _sendMessage,
                    ),
                  ),
                  if (_sending)
                    const Padding(
                      padding: EdgeInsets.all(12),
                      child: SizedBox(
                        width: 20,
                        height: 20,
                        child: CircularProgressIndicator(
                          strokeWidth: 2,
                          valueColor: AlwaysStoppedAnimation(
                              AppColors.accentBeige),
                        ),
                      ),
                    )
                  else
                    IconButton(
                      icon: const Icon(Icons.send_rounded,
                          color: AppColors.accentBeige),
                      onPressed: () =>
                          _sendMessage(_msgCtrl.text),
                    ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _ChatBubble extends StatelessWidget {
  final Map<String, dynamic> message;
  const _ChatBubble({required this.message});

  bool get _isUser => message['sender'] == 'user';
  bool get _isAi => message['sender'] == 'ai';

  @override
  Widget build(BuildContext context) {
    final text = message['message'] as String? ?? '';
    final mediaUrl = message['mediaUrl'] as String?;
    final ts = message['timestamp'] as int?;
    final senderName = message['senderName'] as String?;

    return Align(
      alignment: _isUser ? Alignment.centerRight : Alignment.centerLeft,
      child: Container(
        margin: const EdgeInsets.symmetric(vertical: 4),
        constraints: BoxConstraints(
          maxWidth: MediaQuery.of(context).size.width * 0.8,
        ),
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
        decoration: BoxDecoration(
          color: _isUser
              ? AppColors.accentBeige.withValues(alpha: 0.2)
              : _isAi
                  ? AppColors.oliveHigh.withValues(alpha: 0.25)
                  : AppColors.bgCard,
          borderRadius: BorderRadius.only(
            topLeft: const Radius.circular(16),
            topRight: const Radius.circular(16),
            bottomLeft:
                _isUser ? const Radius.circular(16) : Radius.zero,
            bottomRight:
                _isUser ? Radius.zero : const Radius.circular(16),
          ),
          border: Border.all(
            color: _isUser
                ? AppColors.accentBeige.withValues(alpha: 0.15)
                : AppColors.oliveMid.withValues(alpha: 0.2),
          ),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            if (senderName != null)
              Padding(
                padding: const EdgeInsets.only(bottom: 4),
                child: Text(
                  senderName,
                  style: AppFonts.label(
                    color: _isAi
                        ? AppColors.okGreen
                        : AppColors.accentBeige,
                  ),
                ),
              ),
            if (mediaUrl != null)
              GestureDetector(
                onTap: () =>
                    ImageLightbox.show(context, mediaUrl),
                child: ClipRRect(
                  borderRadius: BorderRadius.circular(8),
                  child: CachedNetworkImage(
                    imageUrl: mediaUrl,
                    height: 180,
                    width: double.infinity,
                    fit: BoxFit.cover,
                    placeholder: (_, __) => Container(
                      height: 180,
                      color: AppColors.bgInput,
                      child: const Center(
                        child: CircularProgressIndicator(
                          valueColor: AlwaysStoppedAnimation(
                              AppColors.accentBeige),
                        ),
                      ),
                    ),
                    errorWidget: (_, __, ___) => Container(
                      height: 80,
                      color: AppColors.bgInput,
                      child: const Icon(Icons.broken_image,
                          color: AppColors.textMuted),
                    ),
                  ),
                ),
              ),
            if (text.isNotEmpty && text != '[Image]')
              Padding(
                padding: EdgeInsets.only(top: mediaUrl != null ? 8 : 0),
                child: Text(
                  text,
                  style: AppFonts.body(
                    color: AppColors.textPrimary,
                    size: 14,
                  ),
                ),
              ),
            if (ts != null)
              Padding(
                padding: const EdgeInsets.only(top: 4),
                child: Text(
                  timeago.format(
                      DateTime.fromMillisecondsSinceEpoch(ts)),
                  style: AppFonts.bodyMuted(),
                ),
              ),
          ],
        ),
      ),
    );
  }
}
