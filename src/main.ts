// Composition root: the only file that knows every layer. It builds the adapters
// and hands them to the UI; nothing imports it.
import { mount } from 'svelte';
import App from './ui/App.svelte';

const target = document.getElementById('app');
if (!target) throw new Error('index.html has no #app element');

mount(App, { target });
