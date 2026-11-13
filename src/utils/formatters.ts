/**
 * Indian Number Formatting and Currency Helpers
 * Follows the Indian grouping pattern: 1,00,000 (One Lakh), 1,00,00,000 (One Crore)
 */

export function formatIndianCurrency(
  amount: number,
  options: {
    showSymbol?: boolean;
    currencySymbol?: string;
    showDecimals?: boolean;
    compact?: boolean;
  } = {}
): string {
  const {
    showSymbol = true,
    currencySymbol = '₹',
    showDecimals = false,
    compact = false,
  } = options;

  if (isNaN(amount) || amount === null || amount === undefined) {
    return `${showSymbol ? currencySymbol + ' ' : ''}0`;
  }

  const isNegative = amount < 0;
  const absAmount = Math.abs(amount);

  if (compact) {
    if (absAmount >= 10000000) {
      const cr = (absAmount / 10000000).toFixed(2).replace(/\.00$/, '');
      return `${isNegative ? '-' : ''}${showSymbol ? currencySymbol + ' ' : ''}${cr} Cr`;
    }
    if (absAmount >= 100000) {
      const lakh = (absAmount / 100000).toFixed(2).replace(/\.00$/, '');
      return `${isNegative ? '-' : ''}${showSymbol ? currencySymbol + ' ' : ''}${lakh} L`;
    }
    if (absAmount >= 1000) {
      const k = (absAmount / 1000).toFixed(1).replace(/\.0$/, '');
      return `${isNegative ? '-' : ''}${showSymbol ? currencySymbol + ' ' : ''}${k} k`;
    }
  }

  const roundedAbs = showDecimals
    ? Number(absAmount.toFixed(2))
    : Math.round(absAmount);

  const formattedNumber = new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: showDecimals ? 2 : 0,
    maximumFractionDigits: showDecimals ? 2 : 0,
  }).format(roundedAbs);

  return `${isNegative ? '-' : ''}${showSymbol ? currencySymbol + ' ' : ''}${formattedNumber}`;
}

export function formatDate(timestamp: number, format: 'short' | 'medium' | 'long' | 'time' = 'medium'): string {
  const date = new Date(timestamp);
  if (isNaN(date.getTime())) return '';

  if (format === 'time') {
    return date.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
  }

  if (format === 'short') {
    return date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
  }

  if (format === 'long') {
    return date.toLocaleDateString('en-IN', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      weekday: 'short',
    });
  }

  return date.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function getRelativeTime(timestamp: number): string {
  const now = Date.now();
  const diffMs = now - timestamp;
  const diffSec = Math.floor(diffMs / 1000);
  const diffMin = Math.floor(diffSec / 60);
  const diffHours = Math.floor(diffMin / 60);
  const diffDays = Math.floor(diffHours / 24);

  if (diffSec < 60) return 'Just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  if (diffHours < 24) return `${diffHours}h ago`;
  if (diffDays === 1) return 'Yesterday';
  if (diffDays < 7) return `${diffDays}d ago`;

  return formatDate(timestamp, 'short');
}
