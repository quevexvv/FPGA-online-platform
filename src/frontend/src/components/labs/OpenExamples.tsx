import { useState } from 'react';
import { FpgaBoard } from '@/components/board/FpgaBoard';
import { boardStateFromExample } from '@/components/board/boardLayout';
import { ChevronLeft16Regular, ChevronRight16Regular } from '@fluentui/react-icons';
import { Button, ToggleButton, makeStyles, tokens } from '@fluentui/react-components';
import type { OpenExample } from '@/types';

const useStyles = makeStyles({
  section: { marginTop: '24px', minWidth: 0 },
  heading: { margin: '0 0 8px', fontSize: '16px', fontWeight: '600' },
  wrap: { overflowX: 'auto', maxHeight: '280px' },
  table: {
    borderCollapse: 'collapse',
    width: '100%',
    textAlign: 'left',
    whiteSpace: 'nowrap',
    fontSize: '13px',
    '& th, & td': {
      padding: '8px 8px 8px 0',
      borderBottom: '1px solid ' + tokens.colorNeutralStroke2,
    },
    '& th:last-child, & td:last-child': { paddingRight: 0 },
    '& th': {
      whiteSpace: 'normal',
      position: 'sticky',
      top: 0,
      backgroundColor: tokens.colorNeutralBackground1,
      color: tokens.colorNeutralForeground2,
    },
  },
  selected: { backgroundColor: tokens.colorBrandBackground2 },
  number: { minWidth: '32px' },
  preview: { width: '100%', maxWidth: '460px', margin: '16px auto 0' },
  caption: {
    display: 'flex',
    justifyContent: 'center',
    alignItems: 'center',
    gap: '8px',
    fontWeight: tokens.fontWeightSemibold,
    fontSize: '13px',
    textAlign: 'center',
  },
  hint: { margin: '8px 0', fontSize: '12px', color: tokens.colorNeutralForeground2 },
});

// В задании показываем эталон. Фактический выход появится в отчёте после запуска.
interface ExampleSelection {
  examples: OpenExample[];
  index: number;
  onSelect: (index: number) => void;
}

export function ExpectedBoard({
  examples,
  index,
  onSelect,
  className,
}: ExampleSelection & { className?: string }) {
  const styles = useStyles();
  const example = examples[index];
  if (!example) return null;
  const state = boardStateFromExample(example);
  return (
    <>
      <FpgaBoard className={className} state={state} />
      <div className={styles.caption}>
        {examples.length > 1 && (
          <Button
            size="small"
            appearance="subtle"
            icon={<ChevronLeft16Regular />}
            aria-label="Предыдущий пример"
            disabled={index === 0}
            onClick={() => onSelect(index - 1)}
          />
        )}
        <span aria-live="polite">
          Ожидаемое состояние · Тест {example.vector_index + 1}
          {state.mask !== 0x3ffff && (
            <>
              <br />
              Серые светодиоды не проверяются
            </>
          )}
        </span>
        {examples.length > 1 && (
          <Button
            size="small"
            appearance="subtle"
            icon={<ChevronRight16Regular />}
            aria-label="Следующий пример"
            disabled={index === examples.length - 1}
            onClick={() => onSelect(index + 1)}
          />
        )}
      </div>
    </>
  );
}

export function LabExamples({ examples }: { examples: OpenExample[] }) {
  const styles = useStyles();
  const [index, setIndex] = useState(0);
  if (!examples.length) return null;
  const selection = { examples, index, onSelect: setIndex };
  return (
    <>
      <OpenExamples {...selection} />
      <div className={styles.preview}>
        <ExpectedBoard {...selection} />
      </div>
    </>
  );
}

export function OpenExamples({ examples, index, onSelect }: ExampleSelection) {
  const styles = useStyles();
  if (!examples.length) return null;
  return (
    <section className={styles.section}>
      <h2 className={styles.heading}>Открытые примеры</h2>
      <div className={styles.wrap}>
        <table className={styles.table} aria-label="Открытые примеры">
          <thead>
            <tr>
              <th>Тест</th>
              <th>Вход din</th>
              <th>Сброс</th>
              <th>Такты</th>
              <th>Ожидаемый dout</th>
              <th>Маска</th>
            </tr>
          </thead>
          <tbody>
            {examples.map((example, i) => (
              <tr key={example.vector_index} className={i === index ? styles.selected : undefined}>
                <td>
                  <ToggleButton
                    className={styles.number}
                    appearance={i === index ? 'primary' : 'outline'}
                    size="small"
                    checked={i === index}
                    aria-label={'Показать пример ' + (example.vector_index + 1)}
                    onClick={() => onSelect(i)}
                  >
                    {example.vector_index + 1}
                  </ToggleButton>
                </td>
                <td>
                  <code>{example.din}</code>
                </td>
                <td>{example.reset_before ? 'Да' : 'Нет'}</td>
                <td>{example.steps}</td>
                <td>
                  <code>{example.expected_dout}</code>
                </td>
                <td>
                  <code>{example.mask}</code>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className={styles.hint}>
        Нажмите номер теста, чтобы увидеть пример на плате. Маска задаёт проверяемые биты выхода.
      </p>
    </section>
  );
}
