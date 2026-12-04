import React from 'react';

/**
 * Global Medical Background Component
 * 
 * Features:
 * - Uses the user's pinned medical illustration (/medical-bg.jpg)
 * - CSS background-size: cover, background-position: center, no-repeat
 * - Fixed positioning behind all website sections (z-[-50])
 * - Soft, subtle white overlay (88% opacity) ensuring high contrast and optimal text legibility
 * - Preserves a calming, premium healthcare atmosphere across all pages
 */
export const MedicalBackground: React.FC = () => {
  return (
    <div
      className="fixed inset-0 pointer-events-none select-none z-[-50] overflow-hidden"
      aria-hidden="true"
    >
      {/* Pinned Healthcare Illustration Base */}
      <div
        className="absolute inset-0 bg-cover bg-center bg-no-repeat bg-fixed transform-gpu"
        style={{
          backgroundImage: "url('/medical-bg.jpg')",
        }}
      />
      {/* Soft White Clinical Overlay (~88% opacity) */}
      <div className="absolute inset-0 bg-white/88" />
    </div>
  );
};

