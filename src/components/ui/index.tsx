import {
  cloneElement, createElement, useEffect, useId, useState, useSyncExternalStore,
  type ComponentProps, type ReactElement, type ReactNode,
} from 'react';
import {
  Badge as RadixBadge, Box, Button as RadixButton, Card as RadixCard, Callout,
  Dialog as RadixDialog, Popover, Progress as RadixProgress, Spinner, Table as RadixTable,
  Tabs, Text, TextArea, TextField, Theme,
} from '@radix-ui/themes';
import { Link, NavLink } from 'react-router-dom';

const systemScheme = window.matchMedia('(prefers-color-scheme: dark)');
function subscribeToScheme(listener: () => void) {
  systemScheme.addEventListener('change', listener);
  return () => systemScheme.removeEventListener('change', listener);
}

export function AxisTheme({ preference, children }: { preference: string; children: ReactNode }) {
  const dark = useSyncExternalStore(subscribeToScheme, () => systemScheme.matches);
  const appearance = preference === 'system' ? (dark ? 'dark' : 'light') : preference === 'dark' ? 'dark' : 'light';
  useEffect(() => {
    document.documentElement.dataset.theme = appearance;
    return () => { delete document.documentElement.dataset.theme; };
  }, [appearance]);
  return <Theme appearance={appearance} accentColor="gray" grayColor="gray" radius="medium" hasBackground={false}>
    {children}
  </Theme>;
}

type ActionVariant = 'primary' | 'secondary' | 'quiet';
const buttonVariant = { primary: 'solid', secondary: 'outline', quiet: 'ghost' } as const;

export function Button({ variant = 'secondary', className = '', loading, disabled, children, ...props }:
  Omit<ComponentProps<typeof RadixButton>, 'variant' | 'color' | 'highContrast' | 'asChild'> & { variant?: ActionVariant }) {
  return <RadixButton variant={buttonVariant[variant]} className={'ui-button ' + className}
    disabled={disabled || loading} aria-busy={loading || undefined} {...props}>
    {loading && <Spinner size="1" />}
    {children}
  </RadixButton>;
}

export function ButtonLink({ variant = 'secondary', className = '', ...props }:
  ComponentProps<typeof Link> & { variant?: ActionVariant }) {
  return <RadixButton asChild variant={buttonVariant[variant]} className={'ui-button ' + className}>
    <Link {...props} />
  </RadixButton>;
}

export function Input({ className = '', ...props }: ComponentProps<typeof TextField.Root>) {
  return <TextField.Root {...props} className={'ui-input ' + className} />;
}

export function FileInput({ className = '', ...props }: Omit<ComponentProps<'input'>, 'type'>) {
  return <Box asChild>
    <input {...props} type="file" className={'ui-file ' + className} />
  </Box>;
}

export function Textarea({ className = '', ...props }: ComponentProps<typeof TextArea>) {
  return <TextArea className={'ui-textarea ' + className} {...props} />;
}

export function Select({ className = '', ...props }: ComponentProps<'select'>) {
  return <Box asChild>
    <select className={'ui-select ' + className} {...props} />
  </Box>;
}

export function Checkbox({ className = '', ...props }: Omit<ComponentProps<'input'>, 'type'>) {
  return <Box asChild>
    <input className={'ui-checkbox ' + className} type="checkbox" {...props} />
  </Box>;
}

type FieldControl = Pick<ComponentProps<'input'>, 'aria-describedby' | 'aria-invalid'>;

export function FormField({ label, children, hint, error, checkbox }: {
  label: ReactNode; children: ReactElement<FieldControl>; hint?: ReactNode; error?: ReactNode; checkbox?: boolean;
}) {
  const id = useId();
  const describedBy = [
    children.props['aria-describedby'], hint && id + '-hint', error && id + '-error',
  ].filter(Boolean).join(' ');
  return <div className={checkbox ? 'ui-field ui-field-check' : 'ui-field'}>
    <Text as="label" className="ui-label">
      <span>{label}</span>
      {cloneElement(children, {
        'aria-describedby': describedBy || undefined,
        'aria-invalid': error ? true : children.props['aria-invalid'],
      })}
    </Text>
    {hint && <div id={id + '-hint'} className="field-hint">{hint}</div>}
    {error && <div id={id + '-error'} className="field-error">{error}</div>}
  </div>;
}

export function Card<T extends 'article' | 'div' | 'figure' | 'form' | 'li' | 'section' = 'div'>({
  as, styleType = 'panel', className = '', ...props
}: { as?: T; styleType?: 'panel' | 'tile' | 'inset' | 'metric'; className?: string } & ComponentProps<NoInfer<T>>) {
  return <RadixCard asChild size="1" variant="surface" className={`ui-card ui-card-${styleType} ${className}`}>
    {createElement(as || 'div', props)}
  </RadixCard>;
}

export function Badge({ urgent, children }: { urgent?: boolean; children: ReactNode }) {
  return <RadixBadge size="2" variant="soft" radius="full" className={urgent ? 'ui-badge urgent' : 'ui-badge'}>
    {children}
  </RadixBadge>;
}

export function Alert({ children, tone = 'info', action }: {
  children: ReactNode; tone?: 'info' | 'error' | 'loading'; action?: ReactNode;
}) {
  return <Callout.Root className={'ui-alert ' + tone}
    role={tone === 'error' ? 'alert' : tone === 'loading' ? 'status' : undefined}>
    <Callout.Icon aria-hidden="true">
      {tone === 'loading' ? <Spinner size="2" /> : <span className="alert-mark">{tone === 'error' ? '!' : 'i'}</span>}
    </Callout.Icon>
    <div className="alert-content">{children}{action && <div className="alert-action">{action}</div>}</div>
  </Callout.Root>;
}

export function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return <Box className="ui-empty"><p>{title}</p>{children}</Box>;
}

export function PageHeader({ title, intro, actions }: { title: string; intro?: string; actions?: ReactNode }) {
  return <header className="page-heading">
    <div><h1 dir="auto">{title}</h1>{intro && <p dir="auto">{intro}</p>}</div>
    {actions && <div className="actions">{actions}</div>}
  </header>;
}

export function ShellLayout({ children }: { children: ReactNode }) {
  return <div className="layout">
    <a className="skip" href="#main">Skip to content</a>
    {children}
  </div>;
}

export function Navigation(props: ComponentProps<'nav'>) {
  return <nav {...props} />;
}

export function NavigationLink(props: ComponentProps<typeof NavLink>) {
  return <NavLink {...props} />;
}

export function Subnav({ children, className = '', ...props }: ComponentProps<'nav'>) {
  return <Navigation className={'ui-subnav ' + className} {...props}>{children}</Navigation>;
}

export function MoreMenu({ children, icon, label }: { children: ReactNode; icon: ReactNode; label: string }) {
  const [open, setOpen] = useState(false);
  return <Popover.Root open={open} onOpenChange={setOpen}>
    <Popover.Trigger><Button type="button" variant="quiet" className="mobile-more-trigger">{icon}{label}</Button></Popover.Trigger>
    <Popover.Content side="top" align="end" className="mobile-more" aria-label="More destinations">
      <Navigation aria-label="More destinations" onClick={event => {
        if (event.target instanceof Element && event.target.closest('a, button')) setOpen(false);
      }}>{children}</Navigation>
    </Popover.Content>
  </Popover.Root>;
}

export const Dialog = { ...RadixDialog, Content: DialogContent };

function DialogContent({ className = '', ...props }: ComponentProps<typeof RadixDialog.Content>) {
  return <RadixDialog.Content className={'ui-dialog ' + className} size="3" maxWidth="30rem" {...props} />;
}

export function Disclosure({ title, children, className = '' }: { title: string; children: ReactNode; className?: string }) {
  return <details className={'ui-disclosure ' + className}>
    <summary>{title}</summary>
    <div className="disclosure-content">{children}</div>
  </details>;
}

export function Progress(props: ComponentProps<typeof RadixProgress>) {
  return <RadixProgress size="2" className="ui-progress" {...props} />;
}

function TableRoot({ caption, children, ...props }: ComponentProps<typeof RadixTable.Root> & { caption: string }) {
  return <div className="ui-table" role="region" aria-label={caption} tabIndex={0}>
    <RadixTable.Root variant="surface" {...props}>
      <caption className="visually-hidden">{caption}</caption>
      {children}
    </RadixTable.Root>
  </div>;
}

export const Table = { ...RadixTable, Root: TableRoot };
export { Tabs };
