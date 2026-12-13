import { useEffect, useRef, useState } from 'react';
import { SubmissionLanguage } from '@/types';

interface Draft {
  code: string;
  language: SubmissionLanguage;
}

const prefix = 'fpga:draft:v1:';
function encode(draft: Draft) {
  return prefix + JSON.stringify({ code: draft.code, language: draft.language });
}

function decode(raw: string | null, fallback: Draft): Draft {
  if (raw === null) return fallback;
  if (raw.startsWith(prefix)) {
    try {
      const data = JSON.parse(raw.slice(prefix.length));
      if (
        typeof data?.code === 'string' &&
        (data.language === 'verilog' || data.language === 'systemverilog')
      )
        return data;
    } catch {
      /* Сохраняем исходный текст старого черновика. */
    }
  }
  return { code: raw, language: fallback.language };
}

function load(key: string, fallback: Draft) {
  let shared: string | null = null;
  let backup: string | null = null;
  let warning = false;
  let sharedAvailable = true;
  try {
    shared = localStorage.getItem(key);
  } catch {
    warning = true;
    sharedAvailable = false;
  }
  try {
    backup = sessionStorage.getItem(key);
  } catch {
    warning = true;
  }
  return {
    shared,
    warning,
    draft: decode(backup ?? shared, fallback),
    conflict: sharedAvailable && backup !== null && backup !== shared,
  };
}

// Компонент редактора монтируется отдельно для каждой пары пользователь + работа.
export function useCodeDraft(key: string, fallback: Draft) {
  const [initial] = useState(() => load(key, fallback));
  const [draft, setDraft] = useState(initial.draft);
  const [conflict, setConflict] = useState(initial.conflict);
  const [warning, setWarning] = useState(initial.warning);
  const baseline = useRef(initial.shared);
  const current = useRef(initial.draft);
  const blocked = useRef(initial.conflict);

  useEffect(() => {
    function check(event: StorageEvent) {
      if (event.key !== key && event.key !== null) return;
      try {
        const shared = localStorage.getItem(key);
        if (shared === baseline.current || shared === encode(current.current)) return;
        blocked.current = true;
        setConflict(true);
        sessionStorage.setItem(key, encode(current.current));
      } catch {
        setWarning(true);
      }
    }
    window.addEventListener('storage', check);
    return () => window.removeEventListener('storage', check);
  }, [key]);

  function save(changes: Partial<Draft>, overwrite = false) {
    const next = { ...current.current, ...changes };
    current.current = next;
    setDraft(next);
    const raw = encode(next);
    try {
      sessionStorage.setItem(key, raw);
    } catch {
      setWarning(true);
    }
    try {
      const shared = localStorage.getItem(key);
      if (!overwrite && (blocked.current || (shared !== baseline.current && shared !== raw))) {
        blocked.current = true;
        setConflict(true);
        return false;
      }
      localStorage.setItem(key, raw);
      baseline.current = raw;
      blocked.current = false;
      setConflict(false);
    } catch {
      setWarning(true);
    }
    return !blocked.current;
  }

  function reload() {
    try {
      sessionStorage.removeItem(key);
    } catch {
      setWarning(true);
      // Если вкладка не может пользоваться sessionStorage, читаем общую копию.
    }
    try {
      localStorage.getItem(key);
      window.location.reload();
    } catch {
      setWarning(true);
    }
  }

  function clearSubmitted(sent: Draft) {
    const raw = encode(sent);
    if (encode(current.current) !== raw || blocked.current) return;
    try {
      if (localStorage.getItem(key) === raw) {
        localStorage.removeItem(key);
        baseline.current = null;
      }
    } catch {
      setWarning(true);
    }
    try {
      if (sessionStorage.getItem(key) === raw) sessionStorage.removeItem(key);
    } catch {
      setWarning(true);
    }
  }

  return {
    initialCode: initial.draft.code,
    draft,
    conflict,
    warning,
    save,
    reload,
    clearSubmitted,
  };
}
