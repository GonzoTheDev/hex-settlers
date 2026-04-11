CREATE POLICY "Users can delete their own game history"
ON public.game_history
FOR DELETE
TO authenticated
USING (auth.uid() = user_id);