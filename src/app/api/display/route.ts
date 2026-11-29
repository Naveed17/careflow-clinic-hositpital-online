import { withApi } from '@/lib/server/api';
import { Token } from '@/models/Token';
import { Doctor } from '@/models/Doctor';
import { pkDate } from '@/lib/tz';

/**
 * Waiting-room TV feed: per doctor, who is being called / with the doctor now,
 * and the next few waiting. Only first names leave the server.
 */
export const GET = withApi({ module: 'tokens' }, async (_req, ctx) => {
  const date = pkDate();
  const tokens = await Token.find({
    businessId: ctx.businessId,
    branchId: ctx.branchId,
    date,
    status: { $in: ['waiting', 'called', 'with_doctor'] },
  })
    .select('tokenNumber status type doctorId patientSnapshot.name times.calledAt updatedAt')
    .sort({ tokenNumber: 1 })
    .lean();
  const doctorIds = [...new Set(tokens.map((t) => String(t.doctorId ?? '')).filter(Boolean))];
  const doctors = await Doctor.find({ _id: { $in: doctorIds }, businessId: ctx.businessId }).select('name room avatar').lean();
  const firstName = (n?: string) => (n ?? '').split(' ')[0];
  return {
    date,
    businessName: ctx.business.name,
    doctors: doctors.map((d) => {
      const mine = tokens.filter((t) => String(t.doctorId) === String(d._id));
      const current = mine
        .filter((t) => t.status === 'called' || t.status === 'with_doctor')
        .sort((a, b) => +new Date(b.times?.calledAt ?? b.updatedAt) - +new Date(a.times?.calledAt ?? a.updatedAt))[0];
      return {
        id: String(d._id),
        name: d.name,
        room: d.room ?? null,
        avatar: d.avatar ?? null,
        current: current
          ? { id: String(current._id), tokenNumber: current.tokenNumber, patient: firstName(current.patientSnapshot?.name), status: current.status, calledAt: current.times?.calledAt ?? current.updatedAt }
          : null,
        waiting: mine.filter((t) => t.status === 'waiting').slice(0, 6).map((t) => ({ tokenNumber: t.tokenNumber, priority: t.type === 'priority' || t.type === 'emergency' })),
        waitingCount: mine.filter((t) => t.status === 'waiting').length,
      };
    }),
  };
});
