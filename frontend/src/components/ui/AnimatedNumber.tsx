import { animate, useMotionValue, useTransform, motion } from 'motion/react';
import { useEffect } from 'react';

import { useReducedMotion } from '@/hooks/useReducedMotion';

export interface AnimatedNumberProps {
  value: number;
  duration?: number;
  className?: string;
}

export function AnimatedNumber({ value, duration = 0.6, className }: AnimatedNumberProps) {
  const reduced = useReducedMotion();
  const motionValue = useMotionValue(value);
  const rounded = useTransform(motionValue, (latest) => Math.round(latest));

  useEffect(() => {
    if (reduced) {
      motionValue.set(value);
      return undefined;
    }
    const controls = animate(motionValue, value, { duration, ease: 'easeOut' });
    return () => {
      controls.stop();
    };
  }, [value, reduced, duration, motionValue]);

  return <motion.span className={className}>{rounded}</motion.span>;
}
