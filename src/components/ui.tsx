import {
  useEffect,
  useId,
  useRef,
  useLayoutEffect,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Inbox,
  Info,
  Loader2,
  RefreshCw,
  X,
} from 'lucide-react';
import type { BadgeTone } from '../utils/status';
import { DEMO_MODE } from '../config';
import type { PaginationMeta } from '../types/api';

/* -------------------------------------------------------------------------- */
/* Buttons                                                                    */
/* -------------------------------------------------------------------------- */

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'subtle' | 'success';
type ButtonSize = 'sm' | 'md' | 'lg';

function buttonClass(variant: ButtonVariant, size: ButtonSize, extra = ''): string {
  return ['btn', `btn--${variant}`, `btn--${size}`, extra].filter(Boolean).join(' ');
}

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  icon?: ReactNode;
  block?: boolean;
}

export function Button({
  variant = 'primary',
  size = 'md',
  loading = false,
  icon,
  block = false,
  children,
  className = '',
  disabled,
  type = 'button',
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      className={buttonClass(variant, size, `${block ? 'btn--block' : ''} ${className}`)}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...rest}
    >
      {loading ? <Loader2 size={16} className="spin" aria-hidden="true" /> : icon}
      {children ? <span>{children}</span> : null}
    </button>
  );
}

export function LinkButton({
  to,
  variant = 'primary',
  size = 'md',
  icon,
  children,
  className = '',
  block = false,
}: {
  to: string;
  variant?: ButtonVariant;
  size?: ButtonSize;
  icon?: ReactNode;
  children: ReactNode;
  className?: string;
  block?: boolean;
}) {
  return (
    <Link to={to} className={buttonClass(variant, size, `${block ? 'btn--block' : ''} ${className}`)}>
      {icon}
      <span>{children}</span>
    </Link>
  );
}

/* -------------------------------------------------------------------------- */
/* Form fields                                                                */
/* -------------------------------------------------------------------------- */

export function Field({
  label,
  htmlFor,
  error,
  hint,
  required,
  children,
  className = '',
}: {
  label: ReactNode;
  htmlFor?: string;
  error?: string | string[] | null;
  hint?: ReactNode;
  required?: boolean;
  children: ReactNode;
  className?: string;
}) {
  const errors = Array.isArray(error) ? error : error ? [error] : [];
  return (
    <div className={`field ${errors.length ? 'field--invalid' : ''} ${className}`}>
      <label className="field__label" htmlFor={htmlFor}>
        {label}
        {required ? (
          <span className="field__required" aria-hidden="true">
            {' '}
            *
          </span>
        ) : null}
      </label>
      {children}
      {hint ? <div className="field__hint">{hint}</div> : null}
      {errors.map((message) => (
        <div key={message} className="field__error" role="alert">
          {message}
        </div>
      ))}
    </div>
  );
}

export function TextInput({
  className = '',
  invalid,
  ...rest
}: InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean }) {
  return <input className={`input ${invalid ? 'input--invalid' : ''} ${className}`} aria-invalid={invalid || undefined} {...rest} />;
}

export function SelectInput({
  className = '',
  invalid,
  children,
  ...rest
}: SelectHTMLAttributes<HTMLSelectElement> & { invalid?: boolean }) {
  return (
    <select className={`input select ${invalid ? 'input--invalid' : ''} ${className}`} aria-invalid={invalid || undefined} {...rest}>
      {children}
    </select>
  );
}

export function TextareaInput({
  className = '',
  invalid,
  ...rest
}: TextareaHTMLAttributes<HTMLTextAreaElement> & { invalid?: boolean }) {
  return <textarea className={`input textarea ${invalid ? 'input--invalid' : ''} ${className}`} aria-invalid={invalid || undefined} {...rest} />;
}

export function Checkbox({
  label,
  description,
  className = '',
  ...rest
}: InputHTMLAttributes<HTMLInputElement> & { label: ReactNode; description?: ReactNode; className?: string }) {
  return (
    <label className={`checkbox ${className}`}>
      <input type="checkbox" {...rest} />
      <span className="checkbox__text">
        <span className="checkbox__label">{label}</span>
        {description ? <span className="checkbox__description">{description}</span> : null}
      </span>
    </label>
  );
}

/* -------------------------------------------------------------------------- */
/* Feedback: badges, alerts, states                                           */
/* -------------------------------------------------------------------------- */

export function Badge({ tone = 'neutral', children, className = '' }: { tone?: BadgeTone; children: ReactNode; className?: string }) {
  return <span className={`badge badge--${tone} ${className}`}>{children}</span>;
}

type AlertTone = 'info' | 'success' | 'warning' | 'danger';

export function Alert({
  tone = 'info',
  title,
  children,
  action,
  className = '',
}: {
  tone?: AlertTone;
  title?: ReactNode;
  children?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  const Icon = tone === 'success' ? CheckCircle2 : tone === 'warning' ? AlertTriangle : tone === 'danger' ? AlertCircle : Info;
  return (
    <div className={`alert alert--${tone} ${className}`} role={tone === 'danger' || tone === 'warning' ? 'alert' : 'status'}>
      <Icon size={18} className="alert__icon" aria-hidden="true" />
      <div className="alert__body">
        {title ? <div className="alert__title">{title}</div> : null}
        {children ? <div className="alert__content">{children}</div> : null}
      </div>
      {action ? <div className="alert__action">{action}</div> : null}
    </div>
  );
}

export function Spinner({ size = 18, label }: { size?: number; label?: string }) {
  return (
    <span className="spinner" role={label ? 'status' : undefined} aria-label={label}>
      <Loader2 size={size} className="spin" aria-hidden="true" />
      {label ? <span className="sr-only">{label}</span> : null}
    </span>
  );
}

export function LoadingState({ label = 'Loading…' }: { label?: string }) {
  return (
    <div className="state state--loading" role="status">
      <Spinner size={22} />
      <span>{label}</span>
    </div>
  );
}

export function ErrorState({
  error,
  onRetry,
  title = 'We could not load this data',
}: {
  error: unknown;
  onRetry?: () => void;
  title?: string;
}) {
  const message = error instanceof Error && error.message ? error.message : 'An unexpected error occurred.';
  return (
    <div className="state state--error" role="alert">
      <div className="state__icon state__icon--danger">
        <AlertCircle size={22} aria-hidden="true" />
      </div>
      <div className="state__body">
        <div className="state__title">{title}</div>
        <div className="state__description">{message}</div>
      </div>
      {onRetry ? (
        <Button variant="secondary" size="sm" icon={<RefreshCw size={15} />} onClick={onRetry}>
          Try again
        </Button>
      ) : null}
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
  icon,
}: {
  title: string;
  description?: ReactNode;
  action?: ReactNode;
  icon?: ReactNode;
}) {
  return (
    <div className="state state--empty">
      <div className="state__icon">{icon ?? <Inbox size={22} aria-hidden="true" />}</div>
      <div className="state__body">
        <div className="state__title">{title}</div>
        {description ? <div className="state__description">{description}</div> : null}
      </div>
      {action}
    </div>
  );
}

export function DemoModeBadge() {
  if (!DEMO_MODE) return null;
  return (
    <span className="demo-badge" title="Demo mode: in-browser sample data, no live API calls">
      Demo data
    </span>
  );
}

export function LiveModeBadge() {
  if (DEMO_MODE) return null;
  return (
    <span className="live-badge" title="Connected to the Laravel REST API">
      Live API
    </span>
  );
}

/* -------------------------------------------------------------------------- */
/* Layout primitives                                                          */
/* -------------------------------------------------------------------------- */

export function Card({
  children,
  className = '',
  as: Tag = 'section',
}: {
  children: ReactNode;
  className?: string;
  as?: 'section' | 'div' | 'article' | 'aside';
}) {
  return <Tag className={`card ${className}`}>{children}</Tag>;
}

export function CardHeader({
  title,
  subtitle,
  action,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="card__header">
      <div>
        <h2 className="card__title">{title}</h2>
        {subtitle ? <p className="card__subtitle">{subtitle}</p> : null}
      </div>
      {action ? <div className="card__action">{action}</div> : null}
    </div>
  );
}

export function PageHeader({
  title,
  subtitle,
  actions,
  back,
  eyebrow,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
  back?: { to: string; label: string };
  eyebrow?: ReactNode;
}) {
  return (
    <header className="page-header">
      <div className="page-header__main">
        {back ? (
          <Link to={back.to} className="back-link">
            <ChevronLeft size={15} aria-hidden="true" /> {back.label}
          </Link>
        ) : null}
        {eyebrow ? <div className="page-header__eyebrow">{eyebrow}</div> : null}
        <h1 className="page-header__title">{title}</h1>
        {subtitle ? <p className="page-header__subtitle">{subtitle}</p> : null}
      </div>
      {actions ? <div className="page-header__actions">{actions}</div> : null}
    </header>
  );
}

export function StatCard({
  label,
  value,
  hint,
  icon,
  tone = 'blue',
  to,
}: {
  label: ReactNode;
  value: ReactNode;
  hint?: ReactNode;
  icon?: ReactNode;
  tone?: BadgeTone;
  to?: string;
}) {
  const inner = (
    <>
      <div className={`stat-card__icon stat-card__icon--${tone}`}>{icon}</div>
      <div className="stat-card__body">
        <div className="stat-card__label">{label}</div>
        <div className="stat-card__value">{value}</div>
        {hint ? <div className="stat-card__hint">{hint}</div> : null}
      </div>
    </>
  );
  return to ? (
    <Link to={to} className="stat-card stat-card--link">
      {inner}
    </Link>
  ) : (
    <div className="stat-card">{inner}</div>
  );
}

export function DetailList({
  items,
  columns = 2,
}: {
  items: Array<{ label: ReactNode; value: ReactNode; full?: boolean }>;
  columns?: 1 | 2 | 3;
}) {
  return (
    <dl className={`detail-list detail-list--cols-${columns}`}>
      {items.map((item, index) => (
        <div key={index} className={`detail-list__item ${item.full ? 'detail-list__item--full' : ''}`}>
          <dt>{item.label}</dt>
          <dd>{item.value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Tabs({
  items,
  value,
  onChange,
  label,
}: {
  items: Array<{ key: string; label: ReactNode; count?: number }>;
  value: string;
  onChange: (key: string) => void;
  label?: string;
}) {
  return (
    <div className="tabs" role="tablist" aria-label={label}>
      {items.map((item) => (
        <button
          key={item.key}
          type="button"
          role="tab"
          aria-selected={value === item.key}
          className={`tabs__tab ${value === item.key ? 'is-active' : ''}`}
          onClick={() => onChange(item.key)}
        >
          {item.label}
          {typeof item.count === 'number' ? <span className="tabs__count">{item.count}</span> : null}
        </button>
      ))}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Pagination                                                                 */
/* -------------------------------------------------------------------------- */

export function Pagination({
  meta,
  onPageChange,
  disabled = false,
}: {
  meta: PaginationMeta;
  onPageChange: (page: number) => void;
  disabled?: boolean;
}) {
  if (meta.total === 0) return null;
  const pages: number[] = [];
  const start = Math.max(1, Math.min(meta.current_page - 2, meta.last_page - 4));
  const end = Math.min(meta.last_page, start + 4);
  for (let page = start; page <= end; page += 1) pages.push(page);

  return (
    <nav className="pagination" aria-label="Pagination">
      <div className="pagination__summary">
        Showing <strong>{meta.from ?? 0}</strong>–<strong>{meta.to ?? 0}</strong> of <strong>{meta.total}</strong>
      </div>
      {meta.last_page > 1 ? (
        <div className="pagination__controls">
          <button
            type="button"
            className="pagination__btn"
            onClick={() => onPageChange(meta.current_page - 1)}
            disabled={disabled || meta.current_page <= 1}
            aria-label="Previous page"
          >
            <ChevronLeft size={16} aria-hidden="true" />
          </button>
          {pages.map((page) => (
            <button
              key={page}
              type="button"
              className={`pagination__btn ${page === meta.current_page ? 'is-active' : ''}`}
              onClick={() => onPageChange(page)}
              disabled={disabled}
              aria-current={page === meta.current_page ? 'page' : undefined}
              aria-label={`Page ${page}`}
            >
              {page}
            </button>
          ))}
          <button
            type="button"
            className="pagination__btn"
            onClick={() => onPageChange(meta.current_page + 1)}
            disabled={disabled || meta.current_page >= meta.last_page}
            aria-label="Next page"
          >
            <ChevronRight size={16} aria-hidden="true" />
          </button>
        </div>
      ) : null}
    </nav>
  );
}

/* -------------------------------------------------------------------------- */
/* Modal & confirm dialog                                                     */
/* -------------------------------------------------------------------------- */

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  children,
  footer,
  size = 'md',
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  subtitle?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  size?: 'sm' | 'md' | 'lg';
}) {
  const titleId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const element = dialog.current;
    if (!open || !element) return;
    element.showModal?.();
    return () => element.close?.();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <dialog ref={dialog} aria-labelledby={titleId}
      className="modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className={`modal modal--${size}`}>
        <div className="modal__header">
          <div>
            <h2 id={titleId} className="modal__title">
              {title}
            </h2>
            {subtitle ? <p className="modal__subtitle">{subtitle}</p> : null}
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close dialog">
            <X size={18} aria-hidden="true" />
          </button>
        </div>
        <div className="modal__body">{children}</div>
        {footer ? <div className="modal__footer">{footer}</div> : null}
      </div>
    </dialog>
  );
}

export function ConfirmDialog({
  open,
  title,
  description,
  children,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  tone = 'primary',
  loading = false,
  onConfirm,
  onClose,
}: {
  open: boolean;
  title: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: 'primary' | 'danger';
  loading?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}) {
  return (
    <Modal
      open={open}
      onClose={loading ? () => undefined : onClose}
      title={title}
      size="sm"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={loading}>
            {cancelLabel}
          </Button>
          <Button variant={tone === 'danger' ? 'danger' : 'primary'} loading={loading} onClick={onConfirm}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      {description ? <p className="modal__text">{description}</p> : null}
      {children}
    </Modal>
  );
}
