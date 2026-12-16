import React from 'react';
import { makeStyles, mergeClasses } from '@fluentui/react-components';
import type { Reading } from './runFrames';
import boardImage from '@/assets/fpga-board.svg';
import {
  BOARD_HEIGHT,
  BOARD_WIDTH,
  BoardState,
  ExpectedState,
  isBitSet,
  isLedMismatch,
  LedPin,
  ledColors,
  leds,
  MISMATCH_COLOR,
  mismatchedLeds,
  SwitchPin,
  switches,
} from './boardLayout';

// Верх светодиодов и переключателей на картинке
const LED_Y = 370;
const SWITCH_Y = 396;

const useStyles = makeStyles({
  // Ширину плата берёт у родителя, а высоту считает сама по viewBox.
  // Ограничить высоту можно снаружи через className
  board: {
    display: 'block',
    width: '100%',
  },
});

type DisplayState = BoardState | ExpectedState | Reading | null;

// В эталоне серым отмечаем выходы без требования. В результате видны все измеренные биты.
const Led: React.FC<{ led: LedPin; state: DisplayState }> = ({ led, state }) => {
  const unspecified = state?.dout === null && !isBitSet(state.mask, led.bit);
  const isOn =
    !!state && !unspecified && isBitSet(state.dout === null ? state.expected : state.dout, led.bit);
  const isMismatch = state?.dout != null && state.expected !== null && isLedMismatch(state, led);
  const colors = ledColors[led.color];

  let hint = led.name + ': ';
  if (!state) hint += 'нет данных';
  else if (unspecified) hint += 'состояние не задано';
  else if (state.dout === null) hint += isOn ? 'должен гореть' : 'должен быть погашен';
  else {
    hint += isOn ? 'горит' : 'не горит';
    if (state.mask === null) hint += ', измерение без оценки';
    else if (!isBitSet(state.mask, led.bit)) hint += ', не проверяется';
    else if (isMismatch) hint += isOn ? ', должен быть погашен' : ', должен гореть';
  }

  return (
    <g>
      <title>{hint}</title>
      {/* Свечение — два полупрозрачных прямоугольника побольше под самим светодиодом */}
      {isOn && (
        <>
          <rect
            x={led.x - 9.5}
            y={LED_Y - 6.5}
            width={19}
            height={23}
            rx={7}
            fill={colors.on}
            fillOpacity={0.18}
          />
          <rect
            x={led.x - 6.5}
            y={LED_Y - 3.5}
            width={13}
            height={17}
            rx={4}
            fill={colors.on}
            fillOpacity={0.45}
          />
        </>
      )}
      <rect
        x={led.x - 3.5}
        y={LED_Y - 0.5}
        width={7}
        height={11}
        fill={unspecified ? '#85898F' : isOn ? colors.on : colors.off}
        stroke="white"
      />
      {/* Блик, чтобы светодиод выглядел объёмным */}
      <rect
        x={led.x - 1}
        y={LED_Y + 2}
        width={2}
        height={3}
        fill="white"
        fillOpacity={isOn ? 1 : 0.25}
      />
      {isMismatch && (
        <rect
          x={led.x - 7.5}
          y={LED_Y - 4.5}
          width={15}
          height={19}
          rx={3.5}
          fill="none"
          stroke={MISMATCH_COLOR}
          strokeWidth={1.5}
        />
      )}
    </g>
  );
};

// Один переключатель: рычажок вверху — 1, внизу — 0
const Switch: React.FC<{ pin: SwitchPin; state: DisplayState }> = ({ pin, state }) => {
  const isOn = state !== null && isBitSet(state.din, pin.bit);
  const knobY = isOn ? SWITCH_Y : SWITCH_Y + 20;

  return (
    <g>
      <title>{pin.name + ': ' + (state ? Number(isOn) : 'нет данных')}</title>
      {/* Прорезь закрывает рычажок, нарисованный на картинке, и мы рисуем свой */}
      <rect x={pin.x - 8} y={SWITCH_Y} width={16} height={40} fill="#848484" />
      <rect x={pin.x - 7} y={knobY} width={14} height={20} fill="black" />
      {/* Рифление на рычажке */}
      {[3.7, 7.6, 11.5, 15.4].map((offset) => (
        <line
          key={offset}
          x1={pin.x - 7}
          x2={pin.x + 7}
          y1={knobY + offset}
          y2={knobY + offset}
          stroke="#5B5B5B"
          strokeWidth={0.5}
        />
      ))}
    </g>
  );
};

// Описание для скринридера: картинку он не видит, поэтому пересказываем её словами
function describeBoard(state: DisplayState): string {
  if (!state) return 'Отладочная плата с ПЛИС. Результата тестов пока нет';
  const switchBits = switches.map((pin) => (isBitSet(state.din, pin.bit) ? 1 : 0)).join('');
  if (state.dout === null) {
    const lit = leds.filter((led) => isBitSet(state.expected & state.mask, led.bit));
    const unspecified = leds.filter((led) => !isBitSet(state.mask, led.bit));
    return [
      'Ожидаемое состояние. Входы SW9–SW0: ' + switchBits,
      'Должны гореть: ' + (lit.map((led) => led.name).join(', ') || 'нет'),
      unspecified.length ? 'Не заданы: ' + unspecified.map((led) => led.name).join(', ') : '',
    ]
      .filter(Boolean)
      .join('. ');
  }
  const litLeds = leds.filter((led) => isBitSet(state.dout, led.bit)).map((led) => led.name);
  if (state.expected === null) {
    return `Измерение без оценки. Входы SW9–SW0: ${switchBits}. Горят: ${litLeds.join(', ') || 'ни один светодиод'}`;
  }
  const mismatches = mismatchedLeds(state);
  return [
    `Переключатели SW9–SW0: ${switchBits}`,
    `Горят: ${litLeds.length > 0 ? litLeds.join(', ') : 'ни один светодиод'}`,
    mismatches.length > 0 ? `Не совпали: ${mismatches.join(', ')}` : 'Проверяемые выходы совпали',
  ].join('. ');
}

interface FpgaBoardProps {
  // Состояние в выбранном тесте; null — плата «выключена», тестов ещё нет
  state: DisplayState;
  className?: string;
}

// Плата: картинка снизу, поверх неё рисуем переключатели и светодиоды по данным теста
export const FpgaBoard: React.FC<FpgaBoardProps> = ({ state, className }) => {
  const styles = useStyles();

  return (
    <svg
      className={mergeClasses(styles.board, className)}
      viewBox={`0 0 ${BOARD_WIDTH} ${BOARD_HEIGHT}`}
      role="img"
      aria-label={describeBoard(state)}
    >
      <image href={boardImage} width={BOARD_WIDTH} height={BOARD_HEIGHT} />
      {switches.map((pin) => (
        <Switch key={pin.name} pin={pin} state={state} />
      ))}
      {leds.map((led) => (
        <Led key={led.name} led={led} state={state} />
      ))}
    </svg>
  );
};
