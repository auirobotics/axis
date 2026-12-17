import {
  Children, cloneElement, createElement, isValidElement, useEffect, useId, useRef, useState, useSyncExternalStore,
  type ComponentProps, type ReactElement, type ReactNode,
} from 'react';
import {
  Badge as RadixBadge, Box, Button as RadixButton, Card as RadixCard, Callout, Checkbox as RadixCheckbox,
  Dialog as RadixDialog, Popover, Progress as RadixProgress, Spinner, Table as RadixTable,
  Select as RadixSelect, Tabs, Text, TextArea, TextField, Theme,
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

export function FileInput({ id, onChange, disabled, required, 'aria-describedby': describedBy,
  'aria-labelledby': labelledBy, 'aria-invalid': invalidField, ...props }:
  Omit<ComponentProps<'input'>, 'type' | 'ref'>) {
  const input = useRef<HTMLInputElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const messageId = useId();
  const actionId = useId();
  const [filename, setFilename] = useState('');
  const [invalid, setInvalid] = useState(false);
  useEffect(() => {
    const form = input.current?.form;
    function reset() { setFilename(''); setInvalid(false); }
    form?.addEventListener('reset', reset);
    return () => form?.removeEventListener('reset', reset);
  }, []);
  return <div className="ui-file">
    <input {...props} type="file" ref={input} disabled={disabled} required={required}
      className="visually-hidden" tabIndex={-1} aria-hidden="true"
      onInvalid={event => {
        event.preventDefault();
        if (event.currentTarget.form?.querySelector(':invalid') === event.currentTarget) trigger.current?.focus();
        setInvalid(true);
      }}
      onChange={event => {
        const files = event.currentTarget.files;
        setFilename(files && files.length > 1 ? `${files.length} files selected` : files?.[0]?.name ?? '');
        setInvalid(false);
        onChange?.(event);
      }} />
    <Button id={id} ref={trigger} type="button" disabled={disabled}
      aria-invalid={invalid || invalidField}
      aria-labelledby={[actionId, labelledBy].filter(Boolean).join(' ')}
      aria-describedby={[describedBy, messageId].filter(Boolean).join(' ')}
      onClick={() => input.current?.click()}><span id={actionId}>Choose file</span></Button>
    <span id={messageId} className={invalid ? 'field-error' : 'file-name'} aria-live="polite">
      {invalid ? 'Choose a file to continue.' : filename || 'No file selected'}
    </span>
  </div>;
}

export function Textarea({ className = '', ...props }: ComponentProps<typeof TextArea>) {
  return <TextArea className={'ui-textarea ' + className} {...props} />;
}

type OptionProps = { value: string; children: ReactNode };
const emptyChoice = '\0';

export function SelectOption({ value, children }: OptionProps) {
  return <RadixSelect.Item value={value || emptyChoice} className="ui-select-option">{children}</RadixSelect.Item>;
}

function selectOptions(children: ReactNode) {
  return Children.toArray(children).filter((child): child is ReactElement<OptionProps> =>
    isValidElement<OptionProps>(child) && child.type === SelectOption);
}

type SelectProps = Pick<ComponentProps<typeof RadixSelect.Root>, 'name' | 'value' | 'defaultValue' | 'onValueChange' | 'required' | 'disabled'>
  & Pick<ComponentProps<typeof RadixSelect.Trigger>, 'id' | 'aria-describedby' | 'aria-invalid'>
  & { children: ReactNode };

export function Select({ value, defaultValue, onValueChange, name, required, disabled, children, id,
  'aria-describedby': describedBy, 'aria-invalid': invalid }: SelectProps) {
  const options = selectOptions(children);
  const [selection, setSelection] = useState(defaultValue);
  const [missing, setMissing] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const errorId = useId();
  const requested = value ?? selection;
  const current = options.some(option => option.props.value === requested)
    ? requested ?? '' : options[0]?.props.value ?? '';
  const emptyLabel = options.find(option => option.props.value === '')?.props.children;
  const placeholder = typeof emptyLabel === 'string' ? emptyLabel
    : options.length ? 'Select an option' : 'No options available';

  return <div className="ui-select-field" onInvalidCapture={event => {
    if (!(event.target instanceof HTMLSelectElement)) return;
    event.preventDefault();
    if (event.target.form?.querySelector(':invalid') === event.target) trigger.current?.focus();
    setMissing(true);
  }}>
    <RadixSelect.Root name={name} required={required} disabled={disabled} value={current}
      onValueChange={next => {
        const chosen = next === emptyChoice ? '' : next;
        setMissing(false);
        setSelection(chosen);
        onValueChange?.(chosen);
      }}>
      <RadixSelect.Trigger id={id} ref={trigger} placeholder={placeholder} className="ui-select"
        aria-invalid={missing || invalid}
        aria-describedby={[describedBy, missing && errorId].filter(Boolean).join(' ') || undefined} />
      <RadixSelect.Content position="popper" align="start" className="ui-select-menu">
        {options.length ? options : <RadixSelect.Item value={emptyChoice} disabled>No options available</RadixSelect.Item>}
      </RadixSelect.Content>
    </RadixSelect.Root>
    {missing && <div id={errorId} className="field-error" role="alert">Select an option to continue.</div>}
  </div>;
}

export function MultiSelect({ label, name, children, defaultValue = [] }: {
  label: string; name: string; children: ReactNode; defaultValue?: string[];
}) {
  const options = selectOptions(children);
  return <Fieldset legend={label} className="ui-multiselect">
    {options.length ? <div className="multi-options">
      {options.map(({ props: option }) => <FormField key={option.value} checkbox label={option.children}>
        <Checkbox name={name} value={option.value} defaultChecked={defaultValue.includes(option.value)} />
      </FormField>)}
    </div> : <p className="field-hint">No options available.</p>}
  </Fieldset>;
}

export function Fieldset({ legend, children, ...props }: ComponentProps<'fieldset'> & { legend: string }) {
  return <fieldset {...props}>
    <legend>{legend}</legend>
    {children}
  </fieldset>;
}

export function Checkbox({ className = '', onCheckedChange, required, ...props }:
  Omit<ComponentProps<typeof RadixCheckbox>, 'onCheckedChange' | 'color' | 'highContrast'>
  & { onCheckedChange?: (checked: boolean) => void }) {
  const trigger = useRef<HTMLButtonElement>(null);
  const errorId = useId();
  const [missing, setMissing] = useState(false);
  return <span className="ui-checkbox-field" onInvalidCapture={event => {
    if (!(event.target instanceof HTMLInputElement)) return;
    event.preventDefault();
    if (event.target.form?.querySelector(':invalid') === event.target) trigger.current?.focus();
    setMissing(true);
  }}>
    <RadixCheckbox {...props} required={required} ref={trigger} className={'ui-checkbox ' + className}
      aria-invalid={missing || props['aria-invalid']}
      aria-describedby={[props['aria-describedby'], missing && errorId].filter(Boolean).join(' ') || undefined}
      onCheckedChange={checked => { setMissing(false); onCheckedChange?.(checked === true); }} />
    {missing && <span id={errorId} className="field-error" role="alert">Check this box to continue.</span>}
  </span>;
}

type FieldControl = Pick<ComponentProps<'input'>, 'id' | 'aria-describedby' | 'aria-invalid' | 'aria-labelledby'>;

export function FormField({ label, children, hint, error, checkbox }: {
  label: ReactNode; children: ReactElement<FieldControl>; hint?: ReactNode; error?: ReactNode; checkbox?: boolean;
}) {
  const id = useId();
  const controlId = children.props.id || id + '-control';
  const describedBy = [
    children.props['aria-describedby'], hint && id + '-hint', error && id + '-error',
  ].filter(Boolean).join(' ');
  return <div className={checkbox ? 'ui-field ui-field-check' : 'ui-field'}>
    <div className="field-control">
      <Text as="label" id={id + '-label'} htmlFor={controlId} className="ui-label">{label}</Text>
      {cloneElement(children, {
        id: controlId,
        ...(children.type === FileInput && { 'aria-labelledby': id + '-label' }),
        'aria-describedby': describedBy || undefined,
        'aria-invalid': error ? true : children.props['aria-invalid'],
      })}
    </div>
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
  const [open, setOpen] = useState(false);
  const id = useId();
  return <div className={'ui-disclosure ' + className} data-state={open ? 'open' : 'closed'}>
    <Button type="button" variant="quiet" className="disclosure-trigger" aria-expanded={open} aria-controls={id}
      onClick={() => setOpen(value => !value)}>
      <span>{title}</span><span className="disclosure-chevron" aria-hidden="true" />
    </Button>
    <div id={id} className="disclosure-content" hidden={!open}>{children}</div>
  </div>;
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
