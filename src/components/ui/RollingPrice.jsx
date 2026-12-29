import { useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';

const rupees = new Intl.NumberFormat('en-IN', {
  style: 'currency', currency: 'INR', maximumFractionDigits: 0,
});

// Right-aligned columns keep the units/tens in place across 999 → 1,000.
// Motion follows the rolling-stepper pattern: https://21st.dev/@henriquegpb/components/microkit-rolling-number-stepper
export default function RollingPrice({ amount }) {
  const reducedMotion = useReducedMotion();
  const [change, setChange] = useState({ value: amount, direction: 1 });
  if (change.value !== amount) {
    setChange({ value: amount, direction: amount > change.value ? 1 : -1 });
  }

  const formatted = rupees.format(amount);
  if (reducedMotion) return <span className="whitespace-nowrap tabular-nums">{formatted}</span>;

  const characters = [...formatted];
  return (
    <span className="inline-flex whitespace-nowrap align-bottom tabular-nums" data-rolling-price={amount}>
      <span className="sr-only">{formatted}</span>
      <span className="inline-flex" aria-hidden="true">
        {characters.map((character, index) => {
          const digit = /\d/.test(character);
          return (
            <span
              key={characters.length - index}
              className={`relative inline-grid overflow-hidden ${digit ? 'w-[1ch]' : ''}`}
            >
              <AnimatePresence initial={false} custom={change.direction}>
                <motion.span
                  key={character}
                  custom={change.direction}
                  variants={{
                    enter: direction => ({ y: `${direction * 110}%` }),
                    exit: direction => ({ y: `${direction * -110}%` }),
                  }}
                  initial="enter"
                  animate={{ y: '0%' }}
                  exit="exit"
                  transition={{ duration: 0.38, ease: [0.22, 1, 0.36, 1] }}
                  className="[grid-area:1/1]"
                >
                  {character}
                </motion.span>
              </AnimatePresence>
            </span>
          );
        })}
      </span>
    </span>
  );
}
