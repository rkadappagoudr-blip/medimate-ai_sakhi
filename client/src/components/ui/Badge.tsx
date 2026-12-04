import React from 'react';
import clsx from 'clsx';

interface BadgeProps {
  variant?: 'success' | 'warning' | 'danger' | 'info' | 'neutral';
  children: React.ReactNode;
  className?: string;
}

export const Badge: React.FC<BadgeProps> = ({ variant = 'neutral', children, className }) => {
  const styles = {
    success: 'bg-[#E8F5E9] text-[#2E7D32] border-[#C8E6C9] font-bold shadow-xs',
    warning: 'bg-amber-50 text-amber-800 border-amber-200 font-medium',
    danger: 'bg-rose-50 text-rose-700 border-rose-200 font-medium',
    info: 'bg-[#EDF6FD] text-[#1976D2] border-[#D7EBFB] font-semibold',
    neutral: 'bg-[#F4F9FD] text-[#26364A] border-[#D7EBFB]',
  };

  return (
    <span
      className={clsx(
        'inline-flex items-center px-2.5 py-0.5 rounded-full text-xs border tracking-tight',
        styles[variant],
        className
      )}
    >
      {children}
    </span>
  );
};

