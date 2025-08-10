const nodemailer = require('nodemailer');

// Créer un transporteur SMTP
const transporter = nodemailer.createTransport({
    service: 'gmail',
    auth: {
        user: process.env.EMAIL_USER || 'your-email@gmail.com',
        pass: process.env.EMAIL_PASS || 'your-app-specific-password'
    }
});

// Fonction pour générer le contenu HTML de la facture
const generateInvoiceHtml = (order, reservation, user) => {
    const date = new Date().toLocaleDateString();
    const items = order.items.map(item => `
        <tr>
            <td style="padding: 10px; border-bottom: 1px solid #ddd;">${item.menuItem.name}</td>
            <td style="padding: 10px; border-bottom: 1px solid #ddd;">${item.quantity}</td>
            <td style="padding: 10px; border-bottom: 1px solid #ddd;">${item.menuItem.price.toFixed(2)}€</td>
            <td style="padding: 10px; border-bottom: 1px solid #ddd;">${(item.quantity * item.menuItem.price).toFixed(2)}€</td>
        </tr>
    `).join('');

    return `
        <div style="font-family: Arial, sans-serif; max-width: 800px; margin: 0 auto;">
            <h1 style="color: #FF416C;">BookMyTable - Facture</h1>
            <div style="margin: 20px 0; padding: 20px; border: 1px solid #ddd; border-radius: 5px;">
                <h2>Détails de la commande</h2>
                <p><strong>Date:</strong> ${date}</p>
                <p><strong>Client:</strong> ${user.name}</p>
                <p><strong>Restaurant:</strong> ${reservation.restaurant.name}</p>
                <p><strong>Réservation:</strong> ${new Date(reservation.date).toLocaleDateString()} à ${reservation.time}</p>
                
                <table style="width: 100%; border-collapse: collapse; margin-top: 20px;">
                    <thead>
                        <tr style="background-color: #f8f9fa;">
                            <th style="padding: 10px; text-align: left;">Article</th>
                            <th style="padding: 10px; text-align: left;">Quantité</th>
                            <th style="padding: 10px; text-align: left;">Prix unitaire</th>
                            <th style="padding: 10px; text-align: left;">Total</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${items}
                    </tbody>
                    <tfoot>
                        <tr>
                            <td colspan="3" style="padding: 10px; text-align: right;"><strong>Total:</strong></td>
                            <td style="padding: 10px;"><strong>${order.totalAmount.toFixed(2)}€</strong></td>
                        </tr>
                    </tfoot>
                </table>
            </div>
            <div style="margin-top: 20px; font-size: 12px; color: #666;">
                <p>Merci d'avoir choisi BookMyTable!</p>
            </div>
        </div>
    `;
};

// Fonction pour envoyer la facture par email
const sendInvoiceEmail = async (order, reservation, user) => {
    try {
        const mailOptions = {
            from: process.env.EMAIL_USER,
            to: user.email,
            subject: `Facture BookMyTable - ${reservation.restaurant.name}`,
            html: generateInvoiceHtml(order, reservation, user)
        };

        await transporter.sendMail(mailOptions);
        console.log('Invoice email sent successfully');
        return true;
    } catch (error) {
        console.error('Error sending invoice email:', error);
        return false;
    }
};

module.exports = {
    sendInvoiceEmail
}; 