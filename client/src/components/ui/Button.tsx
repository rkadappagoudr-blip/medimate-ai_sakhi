import React from 'react';
import clsx from 'clsx';
import { Loader2 } from 'lucide-react';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'outline' | 'danger' | 'ghost';
  size?: 'sm' | 'md' | 'lg';
  isLoading?: boolean;
  icon?: React.ReactNode;
}

export const Button: React.FC<ButtonProps> = ({
  children,
  className,
  variant = 'primary',
  size = 'md',
  isLoading = false,
  icon,
  disabled,
  ...props
}) => {
  const base = 'inline-flex items-center justify-center font-bold rounded-2xl transition-all duration-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-teal-500 disabled:opacity-50 disabled:cursor-not-allowed select-none active:scale-[0.98]';

  const variants = {
    primary: 'bg-gradient-to-r from-teal-600 via-[#1e88e5] to-ocean-600 text-white shadow-[0_4px_14px_rgba(25,118,210,0.35)] hover:shadow-[0_6px_20px_rgba(25,118,210,0.45)] hover:brightness-105 border border-white/20',
    secondary: 'bg-[#1e2b3b] text-white hover:bg-[#15202c] shadow-[0_4px_14px_rgba(30,43,59,0.25)] hover:shadow-[0_6px_20px_rgba(30,43,59,0.35)]',
    outline: 'border-2 border-[#D7EBFB] text-[#1976D2] bg-white hover:bg-ocean-50/80 hover:border-ocean-300 shadow-xs',
    danger: 'bg-gradient-to-r from-rose-600 to-red-600 text-white hover:from-rose-700 hover:to-red-700 shadow-sm hover:shadow',
    ghost: 'text-[#26364A] hover:bg-ocean-50/60 active:bg-ocean-100/60',
  };

  const sizes = {
    sm: 'text-xs px-3 py-1.5 gap-1.5 min-h-[36px]',
    md: 'text-sm px-4 py-2.5 gap-2 min-h-[44px]',
    lg: 'text-base px-6 py-3.5 gap-2.5 min-h-[50px]',
  };

  return (
    <button
      className={clsx(base, variants[variant], sizes[size], className)}
      disabled={disabled || isLoading}
      {...props}
    >
      {isLoading ? (
        <Loader2 className="w-4 h-4 animate-spin text-current" />
      ) : icon ? (
        <span className="shrink-0">{icon}</span>
      ) : null}
      {children}
    </button>
  );
};

