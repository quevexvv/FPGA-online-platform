import React, { useRef, useState } from 'react';
import {
  Button,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
  DialogTrigger,
  Field,
  Input,
  MessageBar,
  MessageBarBody,
  makeStyles,
  tokens,
} from '@fluentui/react-components';
import { ChevronDown16Regular, Dismiss24Regular } from '@fluentui/react-icons';
import { ApiError } from '@/api/client';
import { describeApiError, isMutationOutcomeUnknown } from '@/api/errorMessages';
import { useAuth } from '@/auth/AuthContext';
import type { User } from '@/types';

const useStyles = makeStyles({
  trigger: {
    minWidth: 0,
    maxWidth: 'clamp(120px, 24vw, 260px)',
    flexShrink: 0,
    padding: '4px 8px',
    gap: '8px',
    justifyContent: 'flex-start',
    textAlign: 'left',
  },
  userInfo: {
    display: 'flex',
    flexDirection: 'column',
    minWidth: 0,
  },
  userText: {
    fontSize: '15px',
    fontWeight: '600',
    color: tokens.colorNeutralForeground1,
    whiteSpace: 'nowrap',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
  },
  groupText: {
    fontSize: '12px',
    fontWeight: '400',
    color: tokens.colorNeutralForeground2,
    whiteSpace: 'nowrap',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
  },
  chevron: { flexShrink: 0 },
  surface: {
    width: 'calc(100vw - 32px)',
    maxWidth: '440px',
    boxSizing: 'border-box',
    backgroundColor: tokens.colorNeutralBackground1,
    borderRadius: tokens.borderRadiusXLarge,
  },
  content: {
    display: 'flex',
    flexDirection: 'column',
    gap: '16px',
  },
  details: {
    display: 'grid',
    gap: '12px',
    margin: 0,
  },
  detailLabel: {
    fontSize: '12px',
    color: tokens.colorNeutralForeground2,
  },
  detailValue: {
    margin: 0,
    fontSize: '14px',
    fontWeight: '600',
    overflowWrap: 'anywhere',
  },
  groupSection: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'stretch',
    gap: '8px',
    paddingTop: '16px',
    borderTop: `1px solid ${tokens.colorNeutralStroke2}`,
  },
  clearButton: { alignSelf: 'flex-start', paddingLeft: 0 },
  actions: { flexWrap: 'wrap' },
});

interface ProfileDialogProps {
  user: User;
  disabled?: boolean;
}

// Состояние формы — только черновик. Подтверждённый профиль хранится в AuthContext.
export const ProfileDialog: React.FC<ProfileDialogProps> = ({ user, disabled }) => {
  const styles = useStyles();
  const { updateGroup, refreshProfile } = useAuth();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(user.group ?? '');
  const [pending, setPending] = useState<'save' | 'refresh' | null>(null);
  const [fieldError, setFieldError] = useState<string>();
  const [message, setMessage] = useState<string | null>(null);
  const [uncertain, setUncertain] = useState(false);
  const pendingRef = useRef(false);
  const canEdit = user.role === 'student';
  const desiredGroup = draft.trim() || null;
  const hasChanges = desiredGroup !== user.group;

  function changeDraft(value: string) {
    setDraft(value);
    setFieldError(undefined);
    setMessage(null);
  }

  function closeOrOpen(nextOpen: boolean) {
    if (pendingRef.current) return;
    if (nextOpen && !uncertain) {
      setDraft(user.group ?? '');
      setFieldError(undefined);
      setMessage(null);
    }
    setOpen(nextOpen);
  }

  // Если PATCH мог выполниться, читаем профиль, а не повторяем изменение вслепую.
  async function reconcileGroup(expected: string | null) {
    try {
      const currentUser = await refreshProfile();
      setUncertain(false);
      if (currentUser.group === expected) {
        setMessage(null);
        setOpen(false);
      } else {
        setMessage(
          'Сервер пока не подтвердил новую группу. Проверьте данные перед повторным сохранением.',
        );
      }
    } catch (error) {
      setUncertain(true);
      setMessage(
        `${describeApiError(error, 'Не удалось проверить профиль')}. Изменение могло сохраниться. Проверьте профиль перед повторной попыткой.`,
      );
    }
  }

  async function handleSave(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canEdit || !hasChanges || uncertain || pendingRef.current) return;
    pendingRef.current = true;
    setPending('save');
    setFieldError(undefined);
    setMessage(null);
    try {
      await updateGroup(desiredGroup);
      setOpen(false);
    } catch (error) {
      if (error instanceof ApiError && error.status === 422) {
        const groupIssues = error.validationIssues.filter(
          (issue) => issue.loc[0] === 'body' && issue.loc[1] === 'group',
        );
        setFieldError(
          groupIssues.some((issue) => issue.type === 'string_too_long')
            ? 'Учебная группа слишком длинная'
            : 'Проверьте учебную группу',
        );
      } else if (isMutationOutcomeUnknown(error)) {
        setUncertain(true);
        setPending('refresh');
        await reconcileGroup(desiredGroup);
      } else {
        setMessage(describeApiError(error, 'Не удалось сохранить учебную группу'));
      }
    } finally {
      pendingRef.current = false;
      setPending(null);
    }
  }

  async function handleRefresh() {
    if (!uncertain || pendingRef.current) return;
    pendingRef.current = true;
    setPending('refresh');
    setMessage(null);
    try {
      await reconcileGroup(desiredGroup);
    } finally {
      pendingRef.current = false;
      setPending(null);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(_, data) => closeOrOpen(data.open)}>
      <DialogTrigger disableButtonEnhancement>
        <Button
          type="button"
          appearance="subtle"
          className={styles.trigger}
          disabled={disabled}
          aria-label="Открыть профиль пользователя"
          title={user.full_name}
        >
          <span className={styles.userInfo}>
            <span className={styles.userText}>{user.full_name}</span>
            {(user.group || canEdit) && (
              <span className={styles.groupText}>{user.group ?? 'Группа не указана'}</span>
            )}
          </span>
          <ChevronDown16Regular className={styles.chevron} aria-hidden="true" />
        </Button>
      </DialogTrigger>
      <DialogSurface className={styles.surface}>
        <form onSubmit={handleSave} noValidate>
          <DialogBody>
            <DialogTitle
              action={
                <DialogTrigger action="close" disableButtonEnhancement>
                  <Button
                    appearance="subtle"
                    type="button"
                    icon={<Dismiss24Regular />}
                    aria-label="Закрыть профиль"
                    disabled={pending !== null}
                  />
                </DialogTrigger>
              }
            >
              Профиль пользователя
            </DialogTitle>
            <DialogContent className={styles.content}>
              <dl className={styles.details}>
                <div>
                  <dt className={styles.detailLabel}>Имя и фамилия</dt>
                  <dd className={styles.detailValue}>{user.full_name}</dd>
                </div>
                <div>
                  <dt className={styles.detailLabel}>Email</dt>
                  <dd className={styles.detailValue}>{user.email}</dd>
                </div>
                <div>
                  <dt className={styles.detailLabel}>Роль</dt>
                  <dd className={styles.detailValue}>{canEdit ? 'Студент' : 'Преподаватель'}</dd>
                </div>
                {!canEdit && user.group && (
                  <div>
                    <dt className={styles.detailLabel}>Учебная группа</dt>
                    <dd className={styles.detailValue}>{user.group}</dd>
                  </div>
                )}
              </dl>
              {canEdit && (
                <div className={styles.groupSection}>
                  <Field
                    label="Учебная группа"
                    hint="Необязательное поле"
                    validationState={fieldError ? 'error' : 'none'}
                    validationMessage={fieldError}
                  >
                    <Input
                      value={draft}
                      placeholder="8К51Т"
                      disabled={pending !== null || uncertain}
                      onChange={(_, data) => changeDraft(data.value)}
                    />
                  </Field>
                  <Button
                    type="button"
                    appearance="transparent"
                    size="small"
                    className={styles.clearButton}
                    disabled={!draft || pending !== null || uncertain}
                    onClick={() => changeDraft('')}
                  >
                    Очистить группу
                  </Button>
                </div>
              )}
              {message && (
                <MessageBar intent={uncertain ? 'warning' : 'error'}>
                  <MessageBarBody>{message}</MessageBarBody>
                </MessageBar>
              )}
            </DialogContent>
            <DialogActions className={styles.actions}>
              <DialogTrigger action="close" disableButtonEnhancement>
                <Button type="button" appearance="secondary" disabled={pending !== null}>
                  {canEdit ? 'Отмена' : 'Закрыть'}
                </Button>
              </DialogTrigger>
              {canEdit &&
                (uncertain ? (
                  <Button
                    type="button"
                    appearance="primary"
                    disabled={pending !== null}
                    onClick={handleRefresh}
                  >
                    {pending === 'refresh' ? 'Проверяем...' : 'Проверить профиль'}
                  </Button>
                ) : (
                  <Button
                    type="submit"
                    appearance="primary"
                    disabled={!hasChanges || pending !== null}
                  >
                    {pending === 'save' ? 'Сохранение...' : 'Сохранить'}
                  </Button>
                ))}
            </DialogActions>
          </DialogBody>
        </form>
      </DialogSurface>
    </Dialog>
  );
};
