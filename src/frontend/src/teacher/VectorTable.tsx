import { Button, Checkbox, Input, makeStyles, tokens } from '@fluentui/react-components';
import {
  Add20Regular,
  Delete20Regular,
  ArrowUp16Regular,
  ArrowDown16Regular,
} from '@fluentui/react-icons';
import type { LabKind } from '@/types';
import { emptyRow, rowError, type VectorRow } from './labForm';
import { useTeacherStyles } from './styles';

const useStyles = makeStyles({
  word: { width: '104px', fontFamily: tokens.fontFamilyMonospace },
  steps: { width: '86px' },
  error: { color: tokens.colorStatusDangerForeground1, margin: 0 },
  tools: { display: 'flex', gap: '4px' },
  table: {
    overflow: 'auto',
    maxHeight: '52vh',
    '& table': { borderSpacing: 0, width: '100%', textAlign: 'left', whiteSpace: 'nowrap' },
    '& th, & td': { padding: '6px', borderBottom: '1px solid ' + tokens.colorNeutralStroke2 },
    '& th': {
      position: 'sticky',
      top: 0,
      zIndex: 2,
      backgroundColor: tokens.colorNeutralBackground1,
      color: tokens.colorNeutralForeground2,
      fontSize: '13px',
    },
  },
});

export function VectorTable({
  rows,
  kind,
  onChange,
  disabled,
}: {
  rows: VectorRow[];
  kind: LabKind;
  onChange: (rows: VectorRow[]) => void;
  disabled: boolean;
}) {
  const s = useTeacherStyles();
  const design = useStyles();
  const timed = kind === 'sequential';
  const count = rows.filter((row) => row.is_public).length;
  const update = (i: number, patch: Partial<VectorRow>) =>
    onChange(rows.map((row, j) => (i === j ? { ...row, ...patch } : row)));
  const move = (i: number, to: number) => {
    const next = rows.slice();
    next.splice(to, 0, ...next.splice(i, 1));
    onChange(next);
  };
  return (
    <div className={s.stack}>
      <div className={s.header}>
        <div>
          <h2 className={s.heading}>Тесты · {rows.length} из 128</h2>
          <p className={s.muted}>Открытых — {count}. Для публикации нужно минимум три.</p>
        </div>
        <div className={s.row}>
          <Button
            icon={<Add20Regular />}
            disabled={disabled || rows.length >= 128}
            onClick={() => onChange([...rows, emptyRow()])}
          >
            Добавить тест
          </Button>
        </div>
      </div>
      <p className={s.muted}>
        Вход din — 10 бит, выход и маска — 18 бит. Маска 0x3ffff проверяет все выходы. Тесты без
        отметки «Открытый» скрыты от студентов.
      </p>
      {rows.length > 0 && (
        <div className={design.table}>
          <table aria-label="Тесты лабораторной">
            <thead>
              <tr>
                <th>№</th>
                <th>Вход din</th>
                <th>Выход dout</th>
                <th>Маска</th>
                {timed && (
                  <>
                    <th>Такты</th>
                    <th>Сброс</th>
                  </>
                )}
                <th>Открытый</th>
                <th>Действия</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row, i) => {
                const reason = rowError(row, kind);
                const n = i + 1;
                return (
                  <tr key={i}>
                    <td>{n}</td>
                    {(['din', 'expected_dout', 'mask'] as const).map((field) => (
                      <td key={field}>
                        <Input
                          className={design.word}
                          disabled={disabled}
                          aria-label={field + ' ' + n}
                          value={row[field]}
                          onChange={(_, d) => update(i, { [field]: d.value.trim().toLowerCase() })}
                        />
                      </td>
                    ))}
                    {timed && (
                      <>
                        <td>
                          <Input
                            className={design.steps}
                            inputMode="numeric"
                            aria-label={'Такты ' + n}
                            disabled={disabled}
                            value={row.steps}
                            onChange={(_, d) => update(i, { steps: d.value })}
                          />
                        </td>
                        <td>
                          <Checkbox
                            aria-label={'Сброс ' + n}
                            disabled={disabled}
                            checked={row.reset_before}
                            onChange={(_, d) => update(i, { reset_before: d.checked === true })}
                          />
                        </td>
                      </>
                    )}
                    <td>
                      <Checkbox
                        aria-label={'Открытый ' + n}
                        disabled={disabled}
                        checked={row.is_public}
                        onChange={(_, d) => update(i, { is_public: d.checked === true })}
                      />
                    </td>
                    <td>
                      <div className={design.tools}>
                        <Button
                          appearance="subtle"
                          size="small"
                          icon={<ArrowUp16Regular />}
                          disabled={disabled || !i}
                          aria-label={'Поднять тест ' + n}
                          onClick={() => move(i, i - 1)}
                        />
                        <Button
                          appearance="subtle"
                          size="small"
                          icon={<ArrowDown16Regular />}
                          disabled={disabled || n === rows.length}
                          aria-label={'Опустить тест ' + n}
                          onClick={() => move(i, i + 1)}
                        />
                        <Button
                          appearance="subtle"
                          size="small"
                          icon={<Delete20Regular />}
                          disabled={disabled}
                          aria-label={'Удалить тест ' + n}
                          onClick={() => {
                            if (window.confirm('Удалить тест ' + n + ' из черновика?'))
                              onChange(rows.filter((_, k) => k !== i));
                          }}
                        />
                      </div>
                      {reason && <div className={design.error}>{reason}</div>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
