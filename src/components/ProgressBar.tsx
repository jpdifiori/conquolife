import './ProgressBar.css';

interface ProgressBarProps {
  /** Value between 0 and 100 */
  value: number;
}

export function ProgressBar({ value }: ProgressBarProps) {
  const clampedValue = Math.min(100, Math.max(0, value));

  return (
    <div className="progress-bar" role="progressbar" aria-valuenow={clampedValue} aria-valuemin={0} aria-valuemax={100}>
      <div className="progress-bar__track">
        <div className="progress-bar__fill" style={{ width: `${clampedValue}%` }} />
      </div>
    </div>
  );
}
