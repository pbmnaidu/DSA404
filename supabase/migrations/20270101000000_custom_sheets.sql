CREATE TABLE IF NOT EXISTS public.custom_sheets (
  id text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 80),
  problems jsonb NOT NULL CHECK (jsonb_typeof(problems) = 'array'),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS custom_sheets_user_idx ON public.custom_sheets(user_id);
ALTER TABLE public.custom_sheets ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users manage own custom sheets" ON public.custom_sheets;
CREATE POLICY "Users manage own custom sheets" ON public.custom_sheets
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
