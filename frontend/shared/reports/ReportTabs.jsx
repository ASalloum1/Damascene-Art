import PageTabs from '../ui/PageTabs.jsx';

/** The parts of the reports page, for the three staff roles. The open report puts its period and its place at the end of their row (`TabActions`). */
export default function ReportTabs({ english, ...props }) {
  return <PageTabs name="report" english={english} label={english ? 'Report sections' : 'أقسام التقارير والإحصائيات'} {...props} />;
}
