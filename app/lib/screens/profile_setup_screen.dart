import 'package:flutter/material.dart';
import 'package:google_fonts/google_fonts.dart';
import '../core/app_colors.dart';
import '../core/app_constants.dart';
import '../services/auth_service.dart';
import '../services/database_service.dart';
import '../widgets/gradient_button.dart';
import 'splash_screen.dart';

class ProfileSetupScreen extends StatefulWidget {
  const ProfileSetupScreen({super.key});

  @override
  State<ProfileSetupScreen> createState() => _ProfileSetupScreenState();
}

class _ProfileSetupScreenState extends State<ProfileSetupScreen> {
  final _formKey = GlobalKey<FormState>();
  final _nameCtrl = TextEditingController();
  final _phoneCtrl = TextEditingController();
  final _ec1NameCtrl = TextEditingController();
  final _ec1PhoneCtrl = TextEditingController();
  final _ec1EmailCtrl = TextEditingController();
  final _ec2NameCtrl = TextEditingController();
  final _ec2PhoneCtrl = TextEditingController();
  bool _authorized = false;
  bool _loading = false;

  @override
  void dispose() {
    _nameCtrl.dispose();
    _phoneCtrl.dispose();
    _ec1NameCtrl.dispose();
    _ec1PhoneCtrl.dispose();
    _ec1EmailCtrl.dispose();
    _ec2NameCtrl.dispose();
    _ec2PhoneCtrl.dispose();
    super.dispose();
  }

  bool get _canSubmit =>
      _nameCtrl.text.trim().isNotEmpty &&
      _phoneCtrl.text.trim().isNotEmpty &&
      _ec1NameCtrl.text.trim().isNotEmpty &&
      _ec1PhoneCtrl.text.trim().isNotEmpty &&
      _ec1EmailCtrl.text.trim().isNotEmpty &&
      _authorized;

  Future<void> _submit() async {
    if (!_canSubmit || _loading) return;
    setState(() => _loading = true);

    final userId = AuthService.instance.getUserId(context);
    final email = AuthService.instance.getUserEmail(context);

    if (userId == null) return;

    try {
      await DatabaseService.instance.createProfile(userId, {
        'name': _nameCtrl.text.trim(),
        'phone': _phoneCtrl.text.trim(),
        'emergencyContact1Name': _ec1NameCtrl.text.trim(),
        'emergencyContact1Phone': _ec1PhoneCtrl.text.trim(),
        'emergencyContact1Email': _ec1EmailCtrl.text.trim(),
        'emergencyContact2Name': _ec2NameCtrl.text.trim(),
        'emergencyContact2Phone': _ec2PhoneCtrl.text.trim(),
        'role': kRolePatient,
        'mode': kModeNormal,
        'approved': false,
        'email': email ?? '',
      });

      if (mounted) {
        // Navigate to awaiting approval
        Navigator.of(context).pushReplacement(
          MaterialPageRoute(builder: (_) => const _AwaitingApprovalView()),
        );
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text('Failed to save profile: $e'),
            backgroundColor: AppColors.alertRed,
          ),
        );
        setState(() => _loading = false);
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppColors.bgPrimary,
      appBar: AppBar(
        title: const Text('Complete Your Profile'),
        automaticallyImplyLeading: false,
      ),
      body: Form(
        key: _formKey,
        child: ListView(
          padding: const EdgeInsets.all(kPad),
          children: [
            // Step indicator
            Container(
              padding: const EdgeInsets.symmetric(
                  horizontal: 12, vertical: 6),
              decoration: BoxDecoration(
                color: AppColors.accentBeige.withValues(alpha: 0.15),
                borderRadius: BorderRadius.circular(50),
              ),
              child: Text(
                'Step 1 of 1',
                style: GoogleFonts.inter(
                  color: AppColors.accentBeige,
                  fontSize: 12,
                  fontWeight: FontWeight.w500,
                ),
                textAlign: TextAlign.center,
              ),
            ),

            const SizedBox(height: 24),

            // Full Name
            _buildField(
              controller: _nameCtrl,
              label: 'Full Name',
              hint: 'Enter your full name',
              icon: Icons.person_outline,
              required: true,
            ),

            // Phone
            _buildField(
              controller: _phoneCtrl,
              label: 'Phone Number',
              hint: '+91 XXXXX XXXXX',
              icon: Icons.phone_outlined,
              keyboard: TextInputType.phone,
              required: true,
            ),

            const SizedBox(height: 8),
            _divider('Emergency Contacts'),
            const SizedBox(height: 12),

            _buildField(
              controller: _ec1NameCtrl,
              label: 'Contact 1 Name',
              hint: 'Emergency contact name',
              icon: Icons.person_add_outlined,
              required: true,
            ),
            _buildField(
              controller: _ec1PhoneCtrl,
              label: 'Contact 1 Phone',
              hint: '+91 XXXXX XXXXX',
              icon: Icons.phone_outlined,
              keyboard: TextInputType.phone,
              required: true,
            ),
            _buildField(
              controller: _ec1EmailCtrl,
              label: 'Contact 1 Email',
              hint: 'emergency@email.com',
              icon: Icons.email_outlined,
              keyboard: TextInputType.emailAddress,
              required: true,
            ),
            _buildField(
              controller: _ec2NameCtrl,
              label: 'Contact 2 Name (optional)',
              hint: 'Second contact name',
              icon: Icons.person_add_outlined,
            ),
            _buildField(
              controller: _ec2PhoneCtrl,
              label: 'Contact 2 Phone (optional)',
              hint: '+91 XXXXX XXXXX',
              icon: Icons.phone_outlined,
              keyboard: TextInputType.phone,
            ),

            const SizedBox(height: 8),
            _divider('Authorization'),
            const SizedBox(height: 12),

            // Authorization checkbox
            Container(
              padding: const EdgeInsets.all(16),
              decoration: AppColors.cardBox,
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Checkbox(
                    value: _authorized,
                    onChanged: (v) =>
                        setState(() => _authorized = v ?? false),
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: Text(
                      'I authorize Guardian Pulse to contact emergency services and my emergency contacts if a medical emergency is detected',
                      style: GoogleFonts.inter(
                        fontSize: 13,
                        color: AppColors.textSecond,
                        height: 1.5,
                      ),
                    ),
                  ),
                ],
              ),
            ),

            const SizedBox(height: 32),

            // Submit button
            GradientButton(
              label: 'Get Started →',
              loading: _loading,
              onTap: _canSubmit ? _submit : null,
            ),

            const SizedBox(height: 24),
          ],
        ),
      ),
    );
  }

  Widget _buildField({
    required TextEditingController controller,
    required String label,
    required String hint,
    required IconData icon,
    TextInputType? keyboard,
    bool required = false,
  }) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 16),
      child: TextField(
        controller: controller,
        keyboardType: keyboard,
        style: const TextStyle(color: AppColors.textPrimary),
        onChanged: (_) => setState(() {}),
        decoration: InputDecoration(
          labelText: '$label${required ? " *" : ""}',
          hintText: hint,
          prefixIcon: Icon(icon, color: AppColors.textMuted),
        ),
      ),
    );
  }

  Widget _divider(String text) {
    return Row(
      children: [
        Expanded(
            child: Divider(color: AppColors.oliveMid.withValues(alpha: 0.5))),
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: 12),
          child: Text(
            text,
            style: GoogleFonts.poppins(
              fontSize: 13,
              fontWeight: FontWeight.w600,
              color: AppColors.accentBeige,
            ),
          ),
        ),
        Expanded(
            child: Divider(color: AppColors.oliveMid.withValues(alpha: 0.5))),
      ],
    );
  }
}

class _AwaitingApprovalView extends StatelessWidget {
  const _AwaitingApprovalView();

  @override
  Widget build(BuildContext context) {
    final userId = AuthService.instance.getUserId(context);
    if (userId == null) return const SizedBox();

    return Scaffold(
      backgroundColor: AppColors.bgPrimary,
      body: StreamBuilder(
        stream: DatabaseService.instance.watchProfile(userId),
        builder: (context, snapshot) {
          final profile = snapshot.data;
          if (profile != null && profile['approved'] == true) {
            WidgetsBinding.instance.addPostFrameCallback((_) {
              Navigator.of(context).pushReplacement(
                MaterialPageRoute(
                  builder: (_) => 
                    // Import patient_shell would create circular dep so use splash
                    const SplashScreen(),
                ),
              );
            });
          }

          return Center(
            child: Padding(
              padding: const EdgeInsets.all(32),
              child: Container(
                padding: const EdgeInsets.all(32),
                decoration: AppColors.cardBox,
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    const Icon(
                      Icons.hourglass_top_rounded,
                      size: 56,
                      color: AppColors.accentBeige,
                    ),
                    const SizedBox(height: 24),
                    Text(
                      'Awaiting Admin Approval',
                      style: GoogleFonts.poppins(
                        fontSize: 20,
                        fontWeight: FontWeight.bold,
                        color: AppColors.textPrimary,
                      ),
                      textAlign: TextAlign.center,
                    ),
                    const SizedBox(height: 12),
                    Text(
                      'Your account is being reviewed by the admin. You\'ll be redirected automatically once approved.',
                      textAlign: TextAlign.center,
                      style: GoogleFonts.inter(
                        fontSize: 14,
                        color: AppColors.textSecond,
                        height: 1.5,
                      ),
                    ),
                    const SizedBox(height: 24),
                    const SizedBox(
                      width: 32,
                      height: 32,
                      child: CircularProgressIndicator(
                        strokeWidth: 3,
                        valueColor:
                            AlwaysStoppedAnimation(AppColors.accentBeige),
                      ),
                    ),
                  ],
                ),
              ),
            ),
          );
        },
      ),
    );
  }
}
