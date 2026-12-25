import { useEffect, useState } from "react";
import { api } from "../../api/api";
import { getLanguageLocale, useLanguage } from "../../context/LanguageContext";

type UploadInfo = {
  uploaded_at?: string | null;
  uploaded_by?: string | null;
};

export function ShiftplanUploadStatus({ className = "" }: { className?: string }) {
  const { language } = useLanguage();
  const [upload, setUpload] = useState<UploadInfo | null>(null);

  useEffect(() => {
    let active = true;
    void api.get("/schedules/last-upload")
      .then(({ data }) => { if (active) setUpload(data || null); })
      .catch(() => { if (active) setUpload(null); });
    return () => { active = false; };
  }, []);

  const isGerman = language === "de";
  const uploadedAt = upload?.uploaded_at ? new Date(upload.uploaded_at) : null;
  const dateLabel = uploadedAt && !Number.isNaN(uploadedAt.getTime())
    ? uploadedAt.toLocaleString(getLanguageLocale(language), { dateStyle: "short", timeStyle: "short" })
    : null;

  return (
    <span className={className} title={dateLabel || undefined}>
      {isGerman ? "Excel zuletzt hochgeladen: " : "Last Excel upload: "}{dateLabel ? `${dateLabel}${upload?.uploaded_by ? `, ${upload.uploaded_by}` : ""}` : isGerman ? "noch nie" : "never"}
    </span>
  );
}
