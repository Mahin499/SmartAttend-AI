const { createClient } = require('@supabase/supabase-js');
const fs = require('fs');

const supabase = createClient(
  'https://239piywv.ap-southeast.insforge.app',
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3OC0xMjM0LTU2NzgtOTBhYi1jZGVmMTIzNDU2NzgiLCJlbWFpbCI6ImFub25AaW5zZm9yZ2UuY29tIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzI0NzQ0NzV9.ov5mZJsFA7nYhy5JF9NZO35SyJ0guH1utKQd-vIeJ7I'
);

const dataset = JSON.parse(fs.readFileSync('c:/Users/mahin/Desktop/Future Projects/ai_backend/dataset.json', 'utf8'));

dataset.forEach(d => {
  // convert face_encoding back to an array if it isn't one, but it should be
  if (typeof d.face_encoding === 'string') {
    d.face_encoding = JSON.parse(d.face_encoding);
  }
});

async function main() {
  const { data, error } = await supabase.from('students').insert(dataset).select('id');
  if (error) {
    console.error('Insert failed:', error);
  } else {
    console.log(`Successfully inserted ${data.length} students.`);
  }
}
main();
