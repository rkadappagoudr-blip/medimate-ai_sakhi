import React from 'react';
import clsx from 'clsx';

export interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  hover?: boolean;
}

export const Card: React.FC<CardProps> = ({ children, className, hover = false, ...props }) => {
  return (
    <div
      className={clsx(
        'rounded-3xl bg-white border border-[#D7EBFB]/80 shadow-[0_4px_20px_-2px_rgba(25,118,210,0.05),0_2px_6px_-1px_rgba(0,0,0,0.03)] p-5 md:p-6 transition-all duration-200',
        hover && 'hover:shadow-[0_12px_28px_-4px_rgba(25,118,210,0.12)] hover:-translate-y-0.5 hover:border-[#83C2F1] cursor-pointer',
        className
      )}
      {...props}
    >
      {children}
    </div>
  );
};

