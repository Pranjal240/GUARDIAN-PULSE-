import 'package:flutter/material.dart';
import 'package:shimmer/shimmer.dart';
import '../core/app_colors.dart';

/// Skeleton loading card using shimmer
class SkeletonCard extends StatelessWidget {
  final double height;
  final double? width;
  final double radius;

  const SkeletonCard({
    super.key,
    this.height = 100,
    this.width,
    this.radius = 16,
  });

  @override
  Widget build(BuildContext context) {
    return Shimmer.fromColors(
      baseColor: AppColors.bgCard,
      highlightColor: AppColors.oliveMid.withValues(alpha: 0.4),
      child: Container(
        height: height,
        width: width,
        decoration: BoxDecoration(
          color: AppColors.bgCard,
          borderRadius: BorderRadius.circular(radius),
        ),
      ),
    );
  }
}

/// Skeleton for a list of cards
class SkeletonList extends StatelessWidget {
  final int count;
  final double cardHeight;

  const SkeletonList({
    super.key,
    this.count = 3,
    this.cardHeight = 100,
  });

  @override
  Widget build(BuildContext context) {
    return Column(
      children: List.generate(
        count,
        (i) => Padding(
          padding: const EdgeInsets.only(bottom: 12),
          child: SkeletonCard(height: cardHeight),
        ),
      ),
    );
  }
}
