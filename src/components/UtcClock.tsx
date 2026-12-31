import React, { useState, useEffect } from 'react';

function formatUtcTime(): string {
  const now = new Date();
  const hours = String(now.getUTCHours()).padStart(2, '0');
  const mins = String(now.getUTCMinutes()).padStart(2, '0');
  const secs = String(now.getUTCSeconds()).padStart(2, '0');
  return `${hours}:${mins}:${secs} UTC`;
}

export function getUtcCountdownString(): string {
  const now = new Date();
  const nextUtc = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1, 0, 0, 0));
  const diffMs = Math.max(0, nextUtc.getTime() - now.getTime());
  const hours = Math.floor(diffMs / (1000 * 60 * 60));
  const mins = Math.floor((diffMs % (1000 * 60 * 60)) / (1000 * 60));
  const secs = Math.floor((diffMs % (1000 * 60)) / 1000);
  return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

/**
 * Isolated 1-second UTC clock so parent Header/views never re-render every second.
 */
export const UtcClock: React.FC<{ className?: string }> = React.memo(({ className }) => {
  const [utcTime, setUtcTime] = useState<string>(() => formatUtcTime());

  useEffect(() => {
    const interval = setInterval(() => {
      setUtcTime(formatUtcTime());
    }, 1000);
    return () => clearInterval(interval);
  }, []);

  return <span className={className}>{utcTime}</span>;
});

/**
 * Isolated 1-second UTC countdown so parent HomeView/GrabView never re-render every second.
 */
export const UtcCountdown: React.FC<{ className?: string }> = React.memo(({ className }) => {
  const [countdown, setCountdown] = useState<string>(() => getUtcCountdownString());

  useEffect(() => {
    const interval = setInterval(() => {
      setCountdown(getUtcCountdownString());
    }, 1000);
    return () => clearInterval(interval);
  }, []);

  return <span className={className}>{countdown}</span>;
});
