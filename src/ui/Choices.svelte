<script lang="ts" generics="Value extends string">
  interface Props {
    /** What is chosen here, for a screen reader. */
    label: string;
    options: readonly { readonly value: Value; readonly label: string }[];
    chosen: Value;
    onchoose: (value: Value) => void;
  }
  const { label, options, chosen, onchoose }: Props = $props();
  const name = $props.id();
</script>

<fieldset aria-label={label}>
  {#each options as option (option.value)}
    <label class="choice">
      <input
        type="radio"
        {name}
        value={option.value}
        checked={chosen === option.value}
        onchange={() => onchoose(option.value)}
      />
      {option.label}
    </label>
  {/each}
</fieldset>

<style>
  fieldset {
    display: flex;
    flex-wrap: var(--choice-wrap, nowrap);
    justify-content: var(--choice-spread, start);
    gap: 0 var(--choice-gap, 14px);
    min-width: 0;
    margin: 0;
    padding: 0;
    border: 0;
  }
  /* Wider than its word, for a thumb. */
  input {
    position: absolute;
    inset: 0 -7px;
    width: calc(100% + 14px);
    height: 100%;
    margin: 0;
    opacity: 0;
    cursor: inherit;
  }
  @media (max-width: 359px) {
    fieldset {
      gap: 0 var(--choice-gap, 8px);
    }
    input {
      inset: 0 -6px;
      width: calc(100% + 12px);
    }
  }
</style>
