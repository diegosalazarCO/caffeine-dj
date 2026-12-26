<script lang="ts">
  /** A thin cable that gets thick from the left. The numbers are in the text beside it. */
  const { share }: { share: number } = $props();
</script>

<div aria-hidden="true"><i style:width="{Math.min(1, share) * 100}%"></i></div>

<style>
  div {
    display: flex;
    align-items: center;
    height: 16px;
    background: linear-gradient(var(--cable), var(--cable)) center / 100% 1.5px no-repeat;
  }
  i {
    height: 7px;
    background: var(--cable);
  }
</style>
