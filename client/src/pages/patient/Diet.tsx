import React, { useState, useEffect } from 'react';
import { Apple, Sparkles, Send, AlertCircle, Heart, ShieldAlert } from 'lucide-react';
import { api } from '../../services/api';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';

export const DietPage: React.FC = () => {
  const [profile, setProfile] = useState<any>(null);
  const [query, setQuery] = useState('');
  const [responses, setResponses] = useState<Array<{ q: string; a: string }>>([
    {
      q: 'Heart-healthy dietary tips for hypertension and diabetes',
      a: 'Focus on low-sodium foods, rich potassium sources like steamed spinach and beans, whole grains like millets or oats, and lean plant proteins. Avoid packaged snacks high in trans-fats and sodium.',
    },
  ]);
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    api.getPatientProfile()
      .then(res => {
        if (res.success && res.data) setProfile(res.data);
      })
      .catch(() => {});
  }, []);

  const handleAskDiet = async (customQuery?: string) => {
    const qText = customQuery || query;
    if (!qText.trim()) return;

    setIsLoading(true);
    try {
      const prompt = `Diet & Nutrition Question: ${qText}. Patient context: Known allergies: ${profile?.allergies?.join(', ') || 'None reported'}; Chronic conditions: ${profile?.chronicConditions?.join(', ') || 'None reported'}. Provide safe, culturally respectful, non-prescriptive meal advice.`;
      const res = await api.chatSakhi(prompt, { section: 'nutrition' });

      setResponses(prev => [
        {
          q: qText,
          a: res.data?.reply || 'Eat a balanced diet with varied fresh produce, adequate hydration, and moderate portion sizes.',
        },
        ...prev,
      ]);
      if (!customQuery) setQuery('');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl mx-auto animate-fade-in text-[#26364A]">
      <div className="bg-white p-6 rounded-3xl border border-[#D7EBFB] shadow-[0_4px_20px_rgba(25,118,210,0.05)]">
        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#E0F2F1] text-[#00796B] border border-[#B2DFDB] text-xs font-bold mb-2">
          <Apple className="w-3.5 h-3.5 text-[#26A69A]" /> Clinical Nutrition & Diet Advisory
        </div>
        <h1 className="text-2xl font-black text-[#26364A] font-display">Diet & Nutrition Guidance</h1>
        <p className="text-xs text-[#546E7A] font-medium">
          Personalized meal recommendations and dietary principles tailored to your medical history and allergies.
        </p>
      </div>

      {/* Health Profile Integration Card */}
      {profile && (
        <Card className="bg-gradient-to-r from-teal-50 to-ocean-50 border-teal-200">
          <div className="flex items-start gap-3">
            <Heart className="w-5 h-5 text-teal-600 shrink-0 mt-0.5" />
            <div className="text-xs">
              <h4 className="font-bold text-teal-950">Active Health Considerations for Nutrition</h4>
              <div className="mt-1 flex flex-wrap gap-2">
                {profile.allergies?.length > 0 && (
                  <span className="px-2 py-0.5 rounded-md bg-red-100 text-red-800 font-semibold text-[11px]">
                    Allergies: {profile.allergies.join(', ')}
                  </span>
                )}
                {profile.chronicConditions?.length > 0 && (
                  <span className="px-2 py-0.5 rounded-md bg-ocean-100 text-ocean-900 font-semibold text-[11px]">
                    Conditions: {profile.chronicConditions.join(', ')}
                  </span>
                )}
              </div>
            </div>
          </div>
        </Card>
      )}

      {/* Input box */}
      <Card>
        <h3 className="text-sm font-bold text-midnight-950 mb-2">Ask Sakhi about Meals, Foods & Nutrition</h3>
        <div className="flex gap-2">
          <input
            type="text"
            placeholder="e.g. What are good breakfast options for mild hypertension?"
            value={query}
            onChange={e => setQuery(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && handleAskDiet()}
            className="flex-1 rounded-xl border border-midnight-200 px-3.5 py-2.5 text-xs text-midnight-950 focus:outline-none focus:ring-2 focus:ring-teal-500"
          />
          <Button
            variant="primary"
            onClick={() => handleAskDiet()}
            isLoading={isLoading}
            icon={<Send className="w-4 h-4" />}
          >
            Ask
          </Button>
        </div>

        {/* Suggested Quick Questions */}
        <div className="mt-4 flex flex-wrap gap-2 text-xs">
          {[
            'Balanced Indian vegetarian meal plan',
            'Foods to naturally manage blood sugar',
            'High-calcium non-dairy foods',
            'Low-salt Indian spices and flavorings',
          ].map((item, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => handleAskDiet(item)}
              className="px-3 py-1.5 rounded-xl bg-midnight-50 text-midnight-700 hover:bg-teal-50 hover:text-teal-800 text-[11px] font-medium transition-colors"
            >
              🥗 {item}
            </button>
          ))}
        </div>
      </Card>

      {/* Response Q&A Cards */}
      <div className="space-y-4">
        {responses.map((item, idx) => (
          <Card key={idx} className="space-y-2">
            <h4 className="text-sm font-bold text-midnight-950 flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-teal-500" />
              {item.q}
            </h4>
            <div className="p-3.5 rounded-2xl bg-midnight-50/70 border border-midnight-100 text-xs text-midnight-800 leading-relaxed whitespace-pre-wrap">
              {item.a}
            </div>
          </Card>
        ))}
      </div>

      {/* Clinical Disclaimer */}
      <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-start gap-2.5">
        <ShieldAlert className="w-5 h-5 shrink-0 text-amber-700 mt-0.5" />
        <div>
          <span className="font-bold">Nutrition & Health Disclaimer: </span>
          General nutrition advice is educational. For specific clinical conditions, severe food allergies, or medical diets, please consult a certified clinical dietitian or your physician.
        </div>
      </div>
    </div>
  );
};

