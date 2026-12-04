-- Per-sheet snapshots prevent selecting a new curated sheet from overwriting
-- an earlier plan. Study sessions are explicit user-entered time only.
CREATE TABLE IF NOT EXISTS public.sheet_plans (
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  sheet_id TEXT NOT NULL,
  days JSONB NOT NULL DEFAULT '[]'::jsonb,
  start_date TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, sheet_id)
);

CREATE TABLE IF NOT EXISTS public.study_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  minutes INTEGER NOT NULL CHECK (minutes > 0),
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  topic TEXT,
  pattern_id TEXT,
  sheet_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_study_sessions_user_started_at ON public.study_sessions(user_id, started_at DESC);
ALTER TABLE public.sheet_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.study_sessions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can manage own sheet plans" ON public.sheet_plans;
CREATE POLICY "Users can manage own sheet plans" ON public.sheet_plans
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can manage own study sessions" ON public.study_sessions;
CREATE POLICY "Users can manage own study sessions" ON public.study_sessions
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- Backfill existing plans once, without replacing anything a user already has.
INSERT INTO public.sheet_plans (user_id, sheet_id, days, start_date)
SELECT s.user_id, COALESCE(us.active_sheet, 'core404'),
       COALESCE(jsonb_agg(to_jsonb(s) ORDER BY s.seq_index), '[]'::jsonb),
       COALESCE(us.start_date, MIN(s.date), CURRENT_DATE::text)
FROM public.study_days s
LEFT JOIN public.user_settings us ON us.user_id = s.user_id
GROUP BY s.user_id, us.active_sheet, us.start_date
ON CONFLICT (user_id, sheet_id) DO NOTHING;
