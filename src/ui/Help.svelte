<script lang="ts">
  interface Props {
    /** The live Remixer plays. */
    live?: boolean;
  }
  const { live = false }: Props = $props();
</script>

<p>No sound? Turn it up, then close this page and open it again.</p>
<p class="keys">
  Keys: space plays and pauses, N mixes next, B builds while you hold it,
  {live ? 'L loops what plays, 1 to 9 and 0 lock a genre in' : '1 to 4 choose how to mix'}.
</p>

<style>
  p {
    margin-top: 8px;
  }
  .keys {
    display: none;
  }
  @media (hover: hover) {
    .keys {
      display: block;
    }
  }
  @media (min-width: 700px) and (min-height: 600px) {
    p {
      font-size: 17px;
    }
  }
</style>
