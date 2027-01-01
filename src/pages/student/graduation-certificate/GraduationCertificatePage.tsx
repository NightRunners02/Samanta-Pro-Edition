import { useCallback, useEffect, useState } from 'react';
import { GraduationCertificateSection } from '../../../components/student/GraduationCertificateSection';
import { TableSkeleton } from '../../../components/ui/Skeleton';
import { useAuth } from '../../../contexts/AuthContext';
import { supabase } from '../../../lib/supabase';
import type {
  GraduationCertificate,
  GraduationRecord,
  ThesisSubmission,
} from '../../../types/database';

export function GraduationCertificatePage() {
  const { profile } = useAuth();
  const [loading, setLoading] = useState(true);
  const [thesis, setThesis] = useState<ThesisSubmission | null>(null);
  const [graduation, setGraduation] = useState<GraduationRecord | null>(null);
  const [certificates, setCertificates] = useState<GraduationCertificate[]>([]);

  const loadData = useCallback(async () => {
    if (!profile?.id) return;
    setLoading(true);

    const [{ data: tData }, { data: certData }] = await Promise.all([
      supabase
        .from('thesis_submissions')
        .select('*')
        .eq('student_id', profile.id)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle(),
      supabase
        .from('graduation_certificates')
        .select('*')
        .eq('student_id', profile.id)
        .order('version', { ascending: false }),
    ]);

    const currentThesis = (tData as ThesisSubmission) || null;
    setThesis(currentThesis);
    setCertificates((certData || []) as GraduationCertificate[]);

    if (currentThesis) {
      const { data: gradData } = await supabase
        .from('graduation_records')
        .select('*')
        .eq('thesis_id', currentThesis.id)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      setGraduation((gradData as GraduationRecord) || null);
    } else {
      setGraduation(null);
    }
    setLoading(false);
  }, [profile?.id]);

  useEffect(() => {
    loadData();
    if (!profile?.id) return;
    const channel = supabase
      .channel(`student_grad_cert_${profile.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'graduation_certificates', filter: `student_id=eq.${profile.id}` }, loadData)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'graduation_records', filter: `student_id=eq.${profile.id}` }, loadData)
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [loadData, profile?.id]);

  if (loading) return <TableSkeleton rows={4} columns={2} />;

  return (
    <div className="space-y-6 max-w-6xl">
      <div>
        <h1 className="text-xl font-bold tracking-tight">Sertifikat Kelulusan Tugas Akhir</h1>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          Sertifikat kelulusan resmi diterbitkan otomatis setelah yudisium selesai dan status kelulusan ditetapkan oleh admin.
        </p>
      </div>

      <GraduationCertificateSection
        profile={profile}
        thesis={thesis}
        graduation={graduation}
        certificates={certificates}
      />
    </div>
  );
}
