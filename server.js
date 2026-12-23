'use strict';
const app = require('./app');

const port = process.env.PORT || 2000;
app.listen(port, (err) => {
  if (err) {
    console.error(err.message);
    process.exit(1);
  }
  console.log(`CiviLITE is running at http://localhost:${port}`);
});
