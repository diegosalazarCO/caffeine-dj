<script lang="ts">
  import Choices from './Choices.svelte';
  import { FIGURES, type ChosenFigure } from './leg/figures.ts';
  import Setting from './Setting.svelte';

  interface Props {
    figure: ChosenFigure;
    onfigure: (figure: ChosenFigure) => void;
  }
  const { figure, onfigure }: Props = $props();
  const options: { value: ChosenFigure; label: string }[] = [
    { value: 'auto', label: 'Auto' },
    ...FIGURES.map(({ name, label }) => ({ value: name, label })),
  ];
</script>

<Setting title="Figure">
  <Choices label="Figure" {options} chosen={figure} onchoose={onfigure} />
  <p>On Auto the DJ changes it while the music plays.</p>
</Setting>
