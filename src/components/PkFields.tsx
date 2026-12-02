'use client';

import { useState } from 'react';
import TextField, { type TextFieldProps } from '@mui/material/TextField';
import { CNIC_HINT, MOBILE_HINT, cnicDigits, cnicError, formatCnic, formatPkPhone, mobileError, phoneError } from '@/lib/pk';

type BaseProps = Omit<TextFieldProps, 'value' | 'onChange' | 'error' | 'type'> & {
  value: string;
  onChange: (value: string) => void;
  required?: boolean;
};

/**
 * Pakistani phone box: formats 0300-1234567 while typing and shows the error once the
 * user leaves the box (or the number is complete). `kind="phone"` also accepts landlines.
 */
export function PhoneField({ value, onChange, required, kind = 'mobile', helperText, onBlur, slotProps, ...rest }: BaseProps & { kind?: 'mobile' | 'phone' }) {
  const [touched, setTouched] = useState(false);
  const err = kind === 'mobile' ? mobileError(value, required) : phoneError(value, required);
  const digits = value.replace(/\D/g, '').length;
  const show = Boolean(err) && (touched || digits >= 11);
  return (
    <TextField
      {...rest}
      required={required}
      value={kind === 'mobile' ? formatPkPhone(value) : value}
      onChange={(e) => onChange(kind === 'mobile' ? formatPkPhone(e.target.value) : e.target.value.replace(/[^\d+\-\s]/g, '').slice(0, 16))}
      onBlur={(e) => {
        setTouched(true);
        onBlur?.(e);
      }}
      placeholder={rest.placeholder ?? (kind === 'mobile' ? MOBILE_HINT : '03XX-XXXXXXX or 042-XXXXXXXX')}
      error={show}
      helperText={show ? err : helperText}
      slotProps={{ ...slotProps, htmlInput: { inputMode: 'tel', maxLength: 16, ...(slotProps?.htmlInput as object) } }}
    />
  );
}

/** CNIC box: formats 35301-1234567-1 while typing, 13 digits max. */
export function CnicField({ value, onChange, required, helperText, onBlur, slotProps, ...rest }: BaseProps) {
  const [touched, setTouched] = useState(false);
  const err = cnicError(value, required);
  const show = Boolean(err) && (touched || cnicDigits(value).length === 13);
  return (
    <TextField
      {...rest}
      required={required}
      value={formatCnic(value)}
      onChange={(e) => onChange(formatCnic(e.target.value))}
      onBlur={(e) => {
        setTouched(true);
        onBlur?.(e);
      }}
      placeholder={rest.placeholder ?? CNIC_HINT}
      error={show}
      helperText={show ? err : helperText}
      slotProps={{ ...slotProps, htmlInput: { inputMode: 'numeric', maxLength: 15, ...(slotProps?.htmlInput as object) } }}
    />
  );
}
