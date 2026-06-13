import { useEffect, useId, useState } from 'react';
import { createPortal } from 'react-dom';

interface RulesButtonProps {
  className?: string;
}

export function RulesButton({ className = 'button' }: RulesButtonProps): JSX.Element {
  const [isOpen, setIsOpen] = useState(false);
  const titleId = useId();
  const rulesModal =
    isOpen && typeof document !== 'undefined'
      ? createPortal(
          <div className="modal-backdrop" role="presentation" onMouseDown={() => setIsOpen(false)}>
            <section
              aria-labelledby={titleId}
              aria-modal="true"
              className="modal-panel rules-modal"
              role="dialog"
              onMouseDown={(event) => event.stopPropagation()}
            >
              <h2 id={titleId}>Коротко о правилах</h2>
              <ul className="rules-list">
                <li>Играют две команды: красная и синяя.</li>
                <li>Капитаны видят скрытую карту и дают подсказку одним словом и числом.</li>
                <li>Выбранный угадывающий открывает карточки после подтверждения.</li>
                <li>За ход можно открыть максимум на одну карточку больше, чем число в подсказке.</li>
                <li>Нужно открыть все слова своей команды раньше соперников.</li>
                <li>Карточка убийцы сразу завершает партию поражением текущей команды.</li>
                <li>Зрители видят игру, но не участвуют в ходах.</li>
              </ul>
              <div className="actions">
                <button className="button primary" type="button" onClick={() => setIsOpen(false)}>
                  Понятно
                </button>
              </div>
            </section>
          </div>,
          document.body
        )
      : null;

  useEffect(() => {
    if (!isOpen) {
      return undefined;
    }

    function handleKeyDown(event: KeyboardEvent): void {
      if (event.key === 'Escape') {
        setIsOpen(false);
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen]);

  return (
    <>
      <button className={className} type="button" onClick={() => setIsOpen(true)}>
        Правила
      </button>
      {rulesModal}
    </>
  );
}
