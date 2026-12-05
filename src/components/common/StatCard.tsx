import React from 'react';
import { LucideIcon, TrendingUp, TrendingDown, AlertCircle } from 'lucide-react';

interface StatCardProps {
  title: string;
  value: string | number;
  change?: string;
  label?: string;
  icon: LucideIcon;
  variant?: 'blue' | 'indigo' | 'emerald' | 'amber' | 'rose' | 'dark-blue' | 'dark-green' | 'vibrant-blue';
  isAlert?: boolean;
}

export const StatCard: React.FC<StatCardProps> = ({
  title,
  value,
  change,
  label = 'vs last month',
  icon: Icon,
  variant = 'indigo',
  isAlert = false,
}) => {
  const isPositive = change?.startsWith('+');
  const isNegative = change?.startsWith('-');
  const isDarkBlue = variant === 'dark-blue';
  const isDarkGreen = variant === 'dark-green';
  const isVibrantBlue = variant === 'vibrant-blue';
  const isDark = isDarkBlue || isDarkGreen || isVibrantBlue;

  const variantStyles = {
    indigo: {
      cardBg: 'bg-white border border-[#E5E9DF]',
      iconBg: 'bg-[#E8F0DE] text-[#242820] ring-1 ring-[#A3CC68]/40',
    },
    blue: {
      cardBg: 'bg-white border border-[#E5E9DF]',
      iconBg: 'bg-[#E8F0DE] text-[#242820] ring-1 ring-[#A3CC68]/40',
    },
    emerald: {
      cardBg: 'bg-white border border-[#E5E9DF]',
      iconBg: 'bg-[#A3CC68] text-[#242820]',
    },
    amber: {
      cardBg: 'bg-white border border-[#E5E9DF]',
      iconBg: 'bg-[#F2B85B]/25 text-[#242820] ring-1 ring-[#F2B85B]/50',
    },
    rose: {
      cardBg: 'bg-white border border-[#E5E9DF]',
      iconBg: 'bg-[#E97979]/20 text-[#242820] ring-1 ring-[#E97979]/40',
    },
    'dark-blue': {
      cardBg: 'bg-white border border-[#E5E9DF]',
      iconBg: 'bg-[#8B94C8]/20 text-[#242820] ring-1 ring-[#8B94C8]/40',
    },
    'vibrant-blue': {
      cardBg: 'bg-white border border-[#A3CC68]/60',
      iconBg: 'bg-[#A3CC68] text-[#242820] ring-1 ring-[#80BD55]/30',
    },
    'dark-green': {
      cardBg: 'bg-white border border-[#E5E9DF]',
      iconBg: 'bg-[#E8F0DE] text-[#242820] ring-1 ring-[#80BD55]/40',
    },
  }[variant];

  return (
    <div
      className={`relative overflow-hidden rounded-2xl p-6 transition-all duration-200 shadow-[0_2px_10px_rgba(36,40,32,0.04)] hover:shadow-[0_6px_18px_rgba(36,40,32,0.07)] hover:-translate-y-0.5 ${variantStyles.cardBg}`}
    >
      <div className="flex items-center justify-between">
        <div>
          <p className="text-sm font-medium text-[#596054]">
            {title}
          </p>
          <h3 className="mt-2 text-2xl font-bold tracking-tight lg:text-3xl text-[#242820] tabular-nums">
            {value}
          </h3>
        </div>
        <div
          className={`flex h-12 w-12 items-center justify-center rounded-xl shadow-2xs ${variantStyles.iconBg}`}
        >
          <Icon className="h-6 w-6" />
        </div>
      </div>

      <div className="mt-4 flex items-center gap-2 text-xs">
        {change && (
          <span
            className={`inline-flex items-center gap-1 font-semibold tabular-nums ${
              isPositive
                ? isVibrantBlue
                  ? 'text-[#242820] font-bold bg-[#E8F0DE] px-2 py-0.5 rounded-full'
                  : 'text-[#2E5918]'
                : isNegative
                ? 'text-[#9E3535]'
                : 'text-[#596054]'
            }`}
          >
            {isPositive && <TrendingUp className="h-3.5 w-3.5" />}
            {isNegative && <TrendingDown className="h-3.5 w-3.5" />}
            {change}
          </span>
        )}

        {isAlert && (
          <span className="inline-flex items-center gap-1 font-semibold text-[#9E3535]">
            <AlertCircle className="h-3.5 w-3.5" />
            Urgent Action
          </span>
        )}

        {label && (
          <span className="text-[#596054]">
            {label}
          </span>
        )}
      </div>
    </div>
  );
};
