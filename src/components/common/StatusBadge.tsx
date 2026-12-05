import React from 'react';

interface StatusBadgeProps {
  status: string;
  size?: 'sm' | 'md';
}

export const StatusBadge: React.FC<StatusBadgeProps> = ({ status, size = 'md' }) => {
  const norm = status?.toLowerCase() || '';

  let styles = 'bg-[#E8F0DE] text-[#242820] border-[#E5E9DF]';

  if (norm.includes('critical') || norm === 'cancelled' || norm === 'inactive') {
    styles = 'bg-[#E97979]/20 text-[#242820] border-[#E97979]/50';
  } else if (
    norm.includes('low') ||
    norm === 'pending' ||
    norm.includes('shortage') ||
    norm.includes('risk')
  ) {
    styles = 'bg-[#F2B85B]/20 text-[#8F5808] border-[#F2B85B]/60';
  } else if (norm.includes('in stock') || norm === 'paid' || norm === 'active' || norm.includes('healthy')) {
    styles = 'bg-[#E8F0DE] text-[#242820] border-[#80BD55]/50';
  }

  const dotColor =
    norm.includes('critical') || norm === 'cancelled' || norm === 'inactive'
      ? 'bg-[#E97979]'
      : norm.includes('low') ||
        norm === 'pending' ||
        norm.includes('shortage') ||
        norm.includes('risk')
      ? 'bg-[#F2B85B]'
      : norm.includes('in stock') || norm === 'paid' || norm === 'active' || norm.includes('healthy')
      ? 'bg-[#80BD55]'
      : 'bg-[#A3CC68]';

  const pyClass = size === 'sm' ? 'py-0.5 px-2 text-xs' : 'py-1 px-2.5 text-xs font-medium';

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border ${pyClass} font-semibold transition-all ${styles}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${dotColor}`} />
      {status}
    </span>
  );
};
