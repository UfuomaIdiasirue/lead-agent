import { MiniMercorPanel } from '../components/GrowthPanels';

export default function AiDataPage() {
  return (
    <div className="space-y-6">
      <header>
        <p className="text-sm font-semibold uppercase tracking-wide text-teal-glow">Main category</p>
        <h1 className="mt-1">AI data</h1>
        <p className="mt-2 max-w-3xl text-sm text-mist-300">
          Small, middle and big companies in Europe and America, plus other foreign companies,
          that may buy African voice data, experts, annotation, evaluation, localization,
          research or recruitment through BestieConnect.
        </p>
        <p className="mt-2 text-sm text-mist-300">
          Use the Europe, America, Small, Middle and Big filters below. Buyer, data partner
          and contributor-route companies stay separate. Tap Open draft on a company, check the exact contact and words, tick approve, then Send email from your connected Spacemail mailbox. Nothing sends itself.
        </p>
      </header>
      <MiniMercorPanel />
    </div>
  );
}
