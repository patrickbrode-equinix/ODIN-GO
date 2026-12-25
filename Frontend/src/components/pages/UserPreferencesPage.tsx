import EmployeePreferences from "../settings/EmployeePreferences";
import { useLanguage } from "../../context/LanguageContext";

export default function UserPreferencesPage() {
  const { language } = useLanguage();
  const isGerman = language === "de";
  return (
    <div className="flex w-full min-w-0 flex-col gap-4 px-4 py-4 lg:px-6 lg:py-5">
      <header className="page-head"><div className="page-head-text">
        <h1>{isGerman ? "Schichtwünsche" : "Shift wishes"}</h1>
        <p>{isGerman ? "Trag ein, wie du am liebsten arbeitest. Die automatische Planung berücksichtigt deine Angaben." : "Enter how you prefer to work. The automatic planning considers your entries."}</p>
      </div></header>
      <EmployeePreferences />
    </div>
  );
}
