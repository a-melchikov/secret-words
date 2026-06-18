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
              <h2 id={titleId}>Правила игры</h2>
              <div className="rules-scroll">
                <p className="rules-intro">
                  «Секретные слова» — это командная онлайн-игра для друзей. Игроки делятся на красную и синюю команды,
                  капитаны видят скрытую карту слов, дают подсказки, а угадывающие открывают карточки на поле 5×5.
                  Цель — раньше соперников открыть все слова своей команды и не наткнуться на чёрную карту.
                </p>
                <div className="rules-list">
                  <section className="rules-section">
                    <h3>1. Комнаты и участники</h3>
                    <p><span>1.1</span> Игра проходит в приватной комнате по ссылке, коду и паролю.</p>
                    <p><span>1.2</span> В комнате есть красная команда, синяя команда и зрители.</p>
                    <p><span>1.3</span> Игрок выбирает команду в лобби, а зритель может смотреть игру без участия в ходах.</p>
                  </section>
                  <section className="rules-section">
                    <h3>2. Роли</h3>
                    <p><span>2.1</span> В каждой команде есть капитан.</p>
                    <p><span>2.2</span> Капитан видит скрытую карту: какие слова красные, синие, нейтральные и где чёрная карта.</p>
                    <p><span>2.3</span> Обычные игроки и зрители не видят типы закрытых карточек.</p>
                    <p><span>2.4</span> Ведущий комнаты запускает игру и может управлять лобби до старта.</p>
                  </section>
                  <section className="rules-section">
                    <h3>3. Поле</h3>
                    <p><span>3.1</span> В MVP используется поле 5×5, всего 25 карточек.</p>
                    <p><span>3.2</span> На поле есть слова красной команды, синей команды, нейтральные слова и одна чёрная карта.</p>
                    <p><span>3.3</span> Команда первого хода выбирается случайно и получает на одну командную карточку больше.</p>
                  </section>
                  <section className="rules-section">
                    <h3>4. Ход команды</h3>
                    <p><span>4.1</span> Капитан текущей команды выбирает угадывающего.</p>
                    <p><span>4.2</span> Капитан даёт подсказку: одно слово и число. Например: «море 3».</p>
                    <p><span>4.3</span> Подсказка не должна совпадать со словом на поле.</p>
                    <p><span>4.4</span> Выбранный угадывающий открывает карточки после подтверждения.</p>
                    <p><span>4.5</span> За ход можно открыть максимум на одну карточку больше, чем число в подсказке.</p>
                  </section>
                  <section className="rules-section">
                    <h3>5. Открытие карточек</h3>
                    <p><span>5.1</span> Если открыто слово своей команды, оно засчитывается команде.</p>
                    <p><span>5.2</span> Если открыто слово соперников или нейтральное слово, в текущей MVP-версии ход не завершается автоматически.</p>
                    <p><span>5.3</span> Если открыта чёрная карта, текущая команда сразу проигрывает.</p>
                  </section>
                  <section className="rules-section">
                    <h3>6. Победа</h3>
                    <p><span>6.1</span> Команда побеждает, когда открыты все её слова.</p>
                    <p><span>6.2</span> Если команда открыла чёрную карту, она проигрывает.</p>
                  </section>
                  <section className="rules-section">
                    <h3>7. Чат и история</h3>
                    <p><span>7.1</span> В игре есть общий чат и командный чат.</p>
                    <p><span>7.2</span> Капитан во время партии может читать командный чат, но не может писать туда.</p>
                    <p><span>7.3</span> Важные действия сохраняются в истории партии.</p>
                  </section>
                </div>
              </div>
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
