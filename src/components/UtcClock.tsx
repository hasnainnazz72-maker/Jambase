import React, { useState, useEffect } from 'react';
import { formatUtcNow, getUtcCountdownToNextDay } from '../utils/utcTime';

export function getUtcCountdownString(): string {
  return getUtcCountdownToNextDay();
}

/**
 * Isolated 1-second universal UTC clock ("YYYY-MM-DD HH:mm:ss UTC")
 * synchronized with authoritative server UTC time.
 */
export const UtcClock: React.FC<{ className?: string }> = React.memo(({ className }) => {
  const [utcTime, setUtcTime] = useState<string>(() => formatUtcNow());

  useEffect(() => {
    const interval = setInterval(() => {
      setUtcTime(formatUtcNow());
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
