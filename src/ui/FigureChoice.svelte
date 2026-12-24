<script lang="ts">
  import Choices from './Choices.svelte';
  import { FIGURES, type FigureName } from './leg/figures.ts';
  import Setting from './Setting.svelte';

  interface Props {
    figure: FigureName;
    onfigure: (figure: FigureName) => void;
  }
  const { figure, onfigure }: Props = $props();
  const options = FIGURES.map(({ name, label }) => ({ value: name, label }));
</script>

<Setting title="Figure">
  <Choices label="Figure" {options} chosen={figure} onchoose={onfigure} />
</Setting>
