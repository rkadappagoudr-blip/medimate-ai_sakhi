import React from 'react';

interface LogoProps {
  size?: 'sm' | 'md' | 'lg';
  showTagline?: boolean;
  className?: string;
}

export const Logo: React.FC<LogoProps> = ({ size = 'md', showTagline = false, className = '' }) => {
  const iconSizes = {
    sm: 'w-8 h-8',
    md: 'w-10 h-10',
    lg: 'w-16 h-16',
  };

  const titleSizes = {
    sm: 'text-lg font-bold',
    md: 'text-2xl font-bold',
    lg: 'text-3xl font-extrabold',
  };

  return (
    <div className={`flex items-center gap-3 ${className}`}>
      <div className={`relative flex items-center justify-center rounded-2xl bg-gradient-to-br from-[#1976D2] via-[#1565C0] to-[#26A69A] shadow-[0_4px_16px_rgba(25,118,210,0.3)] p-1.5 border border-white/30 ${iconSizes[size]}`}>
        {/* Heart + Leaf + Medical Cross Emblem */}
        <svg viewBox="0 0 100 100" fill="none" className="w-full h-full">
          <path
            d="M50 85 C35 72 20 60 20 45 C20 32 30 24 40 24 C46 24 50 28 50 28 C50 28 54 24 60 24 C70 24 80 32 80 45 C80 60 65 72 50 85Z"
            fill="url(#logo-grad)"
          />
          <path
            d="M52 38 C56 26 68 22 68 22 C68 22 64 34 58 40 C56 42 54 42 52 40 Z"
            fill="#ffffff"
            opacity="0.85"
          />
          {/* Crisp Pure White Medical Cross */}
          <rect x="46" y="44" width="8" height="20" rx="2.5" fill="#ffffff" />
          <rect x="40" y="50" width="20" height="8" rx="2.5" fill="#ffffff" />
          <defs>
            <linearGradient id="logo-grad" x1="20" y1="20" x2="80" y2="80" gradientUnits="userSpaceOnUse">
              <stop stopColor="#26A69A" />
              <stop offset="1" stopColor="#1976D2" />
            </linearGradient>
          </defs>
        </svg>
      </div>

      <div>
        <div className={`tracking-tight text-[#26364A] font-display ${titleSizes[size]} flex items-center gap-1`}>
          MediMate <span className="bg-gradient-to-r from-[#1976D2] to-[#26A69A] bg-clip-text text-transparent">AI</span>
        </div>
        {showTagline && (
          <div className="text-[11px] font-semibold text-[#1976D2] tracking-wide flex items-center gap-1">
            <span className="w-1.5 h-1.5 rounded-full bg-[#26A69A] inline-block animate-pulse"></span>
            Your Health. Our Priority.
          </div>
        )}
      </div>
    </div>
  );
};

