Hemi's Store - Web Technologies Assignment
=======================================

HOW TO RUN (XAMPP)
1. Install XAMPP and start Apache and MySQL from the XAMPP Control Panel.
2. Copy the "ProductHub" folder into C:\xampp\htdocs\
3. Open http://localhost/phpmyadmin , click "Import", choose database.sql, click "Import"/"Go".
4. Open http://localhost/ProductHub/
   (Do not open index.html by double-clicking it; PHP only works through localhost.)

Admin login:  username: admin   password: admin123

An internet connection is needed (Bootstrap, jQuery and DataTables come from CDN links).
Importing database.sql again resets the products to the sample data.
If your MySQL has a password, put it in db.php.

FILES
index.html    Landing page, admin login and admin dashboard (single page site)
images/       Product pictures (SVG)
js/app.js     jQuery + DataTables logic
api.php       Login, logout, create, read, update, delete
db.php        Database connection
database.sql  Tables and sample data

THE 10 FIELDS
Name, Brand, Code, Category, Supplier, Year, Price, Quantity, Colour, Description

DASHBOARD
Add:    fill the top row inside the table, press + (or Enter)
Edit:   press the pencil, change the cells, press the tick (or Enter)
Delete: press the bin and confirm
The landing page shows the changes immediately.
