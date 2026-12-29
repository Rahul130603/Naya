import { useEffect, useRef } from 'react';
import { animate, motion, useMotionValue, useReducedMotion, useTransform } from 'framer-motion';

const rupees = new Intl.NumberFormat('en-IN', {
  style: 'currency', currency: 'INR', maximumFractionDigits: 0,
});

const reelDigits = Array.from({ length: 50 }, (_, index) => index % 10);
const rowHeight = 1.25;

function DigitReel({ amount, place }) {
  const column = Math.floor(amount / 10 ** place);
  const digit = column % 10;
  const previous = useRef(column);
  const position = useMotionValue(20 + digit);
  const y = useTransform(position, value => `${-value * rowHeight}em`);

  useEffect(() => {
    const before = previous.current;
    previous.current = column;
    // A higher column stays still until its actual place value changes.
    if (before === column) return;

    // Rebase onto the identical middle row, preserving the fractional position
    // of an interrupted roll. Fast taps can retarget without snapping back.
    const current = ((position.get() % 10) + 10) % 10 + 20;
    position.set(current);
    const direction = column > before ? 1 : -1;
    let travel = direction > 0
      ? (digit - current % 10 + 10) % 10
      : (current % 10 - digit + 10) % 10;
    // Short changes still get a readable reel rather than a one-frame swap.
    if (travel < 2) travel += 10;
    const controls = animate(position, current + direction * travel, {
      duration: 0.9,
      ease: [0.25, 0.1, 0.25, 1],
      onComplete: () => position.set(20 + digit),
    });
    return () => controls.stop();
  }, [column, digit, position]);

  return (
    <span className="relative inline-block h-[1.25em] w-[1ch] overflow-hidden">
      <motion.span
        className="absolute inset-x-0 top-0 flex flex-col will-change-transform"
        style={{ y }}
        data-price-digit={digit}
      >
        {reelDigits.map((number, index) => (
          <span key={index} className="grid h-[1.25em] shrink-0 place-items-center">{number}</span>
        ))}
      </motion.span>
    </span>
  );
}

export default function RollingPrice({ amount }) {
  const reducedMotion = useReducedMotion();
  const formatted = rupees.format(amount);
  if (reducedMotion) return <span className="whitespace-nowrap tabular-nums">{formatted}</span>;

  const characters = [...formatted];
  let place = characters.filter(character => /\d/.test(character)).length;
  return (
    <span className="inline-flex whitespace-nowrap align-bottom leading-[1.25] tabular-nums" data-rolling-price={amount}>
      <span className="sr-only">{formatted}</span>
      <span className="inline-flex h-[1.25em] items-center" aria-hidden="true">
        {characters.map((character, index) => {
          if (/\d/.test(character)) {
            place -= 1;
            return <DigitReel key={`digit-${place}`} amount={amount} place={place} />;
          }
          // Currency and separators never spin with the numbers.
          return <span key={`separator-${characters.length - index}`}>{character}</span>;
        })}
      </span>
    </span>
  );
}
