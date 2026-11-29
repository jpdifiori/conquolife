import { useState, useRef, useCallback, useEffect } from 'react';
import './OnboardingWizard.css';

interface OnboardingWizardProps {
  onComplete: () => void;
}

const STEPS = [
  { image: '/images/screen3-step1-area.png', alt: 'Elegí el área que mejor vaya con tu objetivo' },
  { image: '/images/screen4-step2-interest.png', alt: 'Seleccioná tu tema principal' },
  { image: '/images/screen5-step3-goals.png', alt: 'Escribí tu objetivo, recibí un desafío a tu medida' },
  { image: '/images/screen6-step4-summary.png', alt: 'Tu privacidad es prioridad' },
];

export function OnboardingWizard({ onComplete }: OnboardingWizardProps) {
  const [currentStep, setCurrentStep] = useState(0);
  const [dragOffsetPx, setDragOffsetPx] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const touchStartX = useRef(0);
  const touchEndX = useRef(0);
  const containerRef = useRef<HTMLDivElement>(null);

  const goTo = useCallback(
    (step: number) => {
      if (step < 0) return;
      if (step >= STEPS.length) {
        onComplete();
        return;
      }
      setCurrentStep(step);
    },
    [onComplete]
  );

  const handleTouchStart = useCallback((e: React.TouchEvent) => {
    touchStartX.current = e.touches[0].clientX;
    touchEndX.current = e.touches[0].clientX;
    setIsDragging(true);
    setDragOffsetPx(0);
  }, []);

  const handleTouchMove = useCallback(
    (e: React.TouchEvent) => {
      touchEndX.current = e.touches[0].clientX;
      const rawDelta = touchEndX.current - touchStartX.current;
      // Rubber-band resistance on first slide when dragging right
      const clampedDelta = currentStep === 0 && rawDelta > 0 ? rawDelta * 0.28 : rawDelta;
      setDragOffsetPx(clampedDelta);
    },
    [currentStep]
  );

  const handleTouchEnd = useCallback(() => {
    const diff = touchStartX.current - touchEndX.current;
    const threshold = 48;
    setIsDragging(false);
    setDragOffsetPx(0);

    if (Math.abs(diff) > threshold) {
      if (diff > 0) {
        goTo(currentStep + 1);
      } else {
        goTo(currentStep - 1);
      }
    }
  }, [currentStep, goTo]);

  // Keyboard navigation for accessibility
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') goTo(currentStep + 1);
      if (e.key === 'ArrowLeft') goTo(currentStep - 1);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [currentStep, goTo]);

  return (
    <div
      className="wizard-screen"
      ref={containerRef}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      onClick={() => goTo(currentStep + 1)}
      role="button"
      tabIndex={0}
      aria-label={`Recorrido inicial, paso ${currentStep + 1} de ${STEPS.length}. Tocá para avanzar.`}
    >
      {/* Carousel track */}
      <div
        className={`wizard-track ${isDragging ? 'wizard-track--dragging' : ''}`}
        style={{
          transform: `translate3d(calc(-${currentStep * 100}% + ${dragOffsetPx}px), 0, 0)`,
        }}
      >
        {STEPS.map((step, i) => (
          <div className="wizard-slide" key={i}>
            <img
              src={step.image}
              alt={step.alt}
              className="screen-bg-img"
              draggable={false}
            />
          </div>
        ))}
      </div>

      {/* Fixed bottom indicator stage — masks static PNG dots & Smart-Animates pill width */}
      <div className="wizard-footer" onClick={e => e.stopPropagation()}>
        <div className="wizard-dots" role="tablist" aria-label="Pasos de bienvenida">
          {STEPS.map((_, i) => {
            const isActive = i === currentStep;
            return (
              <button
                key={i}
                type="button"
                role="tab"
                aria-selected={isActive}
                className={`wizard-dot ${isActive ? 'active' : ''}`}
                onClick={() => goTo(i)}
                aria-label={`Paso ${i + 1} de ${STEPS.length}`}
              >
                <span className="wizard-dot__pill" />
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
