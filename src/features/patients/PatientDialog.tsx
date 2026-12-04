'use client';

import { Alert, Box, Button, Dialog, DialogActions, DialogContent } from '@mui/material';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import {
  FormDialogTitle,
  SubmitButton,
  dialogActionsSx,
  dialogCancelBtnSx,
  dialogContentSx,
  dialogPaperProps,
} from '@/components/DialogUI';
import { api, errorMessage } from '@/lib/api-client';
import type { PatientView } from '@/lib/client-types';
import { showAppToast } from '@/components/AppToast';
import { PatientFields, patientFormBody, patientFormValid, patientToForm, type PatientFormState } from './PatientFields';

/**
 * Add / edit patient. While adding, the name searches existing patients and a typed
 * phone lists the family already on it (pick one instead of adding again).
 */
export function PatientDialog({
  open,
  patient,
  preset,
  onClose,
  onSaved,
}: {
  open: boolean;
  patient?: PatientView | null;
  preset?: Partial<PatientFormState>;
  onClose: () => void;
  onSaved: (patient: PatientView) => void;
}) {
  const qc = useQueryClient();
  const isEditing = Boolean(patient);
  const [form, setForm] = useState<PatientFormState>(() => patientToForm(patient, preset));

  const mutation = useMutation({
    mutationFn: () => {
      const body = patientFormBody(form);
      return isEditing
        ? api<PatientView>(`/api/patients/${patient!._id}`, { method: 'PATCH', body })
        : api<PatientView>('/api/patients', { body });
    },
    onSuccess: (saved) => {
      void qc.invalidateQueries({ queryKey: ['patients'] });
      void qc.invalidateQueries({ queryKey: ['patient', saved._id] });
      showAppToast({ type: 'success', message: isEditing ? 'Patient updated' : `Patient added · MR ${saved.mrNumber}` });
      onSaved(saved);
    },
  });

  return (
    <Dialog fullWidth maxWidth="sm" open={open} onClose={onClose} PaperProps={dialogPaperProps}>
      <FormDialogTitle
        title={isEditing ? 'Edit patient' : 'Add patient'}
        subtitle={isEditing ? `MR ${patient!.mrNumber}` : 'Register a new patient. Existing matches show as you type.'}
      />
      <Box
        component="form"
        onSubmit={(e) => {
          e.preventDefault();
          mutation.mutate();
        }}
      >
        <DialogContent sx={dialogContentSx}>
          <Box sx={{ pt: 0.5 }}>
            {mutation.isError && <Alert severity="error" sx={{ mb: 2 }}>{errorMessage(mutation.error)}</Alert>}
            <PatientFields form={form} setForm={setForm} autoFocus onSelect={isEditing ? undefined : (p) => p && onSaved(p)} />
          </Box>
        </DialogContent>
        <DialogActions sx={dialogActionsSx}>
          <Button onClick={onClose} disabled={mutation.isPending} sx={dialogCancelBtnSx}>
            Cancel
          </Button>
          <SubmitButton type="submit" loading={mutation.isPending} disabled={!patientFormValid(form)}>
            {isEditing ? 'Save' : 'Add patient'}
          </SubmitButton>
        </DialogActions>
      </Box>
    </Dialog>
  );
}
