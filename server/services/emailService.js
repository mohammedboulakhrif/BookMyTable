const nodemailer = require('nodemailer');

// Configuration du transporteur d'e-mail
const createTransporter = async () => {
    // Vérification des variables d'environnement
    if (!process.env.EMAIL_USER || !process.env.EMAIL_PASSWORD) {
        console.error('Configuration email manquante:', {
            hasEmailUser: !!process.env.EMAIL_USER,
            hasEmailPassword: !!process.env.EMAIL_PASSWORD
        });
        return null;
    }

    console.log('Tentative de création du transporteur avec:', {
        email: process.env.EMAIL_USER,
        passwordLength: process.env.EMAIL_PASSWORD?.length
    });

    // Configuration OAuth2 pour Gmail
    return nodemailer.createTransport({
        service: 'gmail',
        auth: {
            user: process.env.EMAIL_USER,
            pass: process.env.EMAIL_PASSWORD
        },
        tls: {
            rejectUnauthorized: false
        },
        debug: true,
        logger: true
    });
};

// Template HTML pour l'e-mail de confirmation de réservation
const getConfirmationEmailTemplate = (reservation) => {
    return `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
            <h2 style="color: #FF416C; text-align: center;">Confirmation de réservation - BookMyTable</h2>
            
            <div style="background: #f8f8f8; padding: 20px; border-radius: 10px; margin: 20px 0;">
                <h3 style="color: #333;">Votre réservation est confirmée !</h3>
                
                <div style="margin: 20px 0;">
                    <p><strong>Restaurant :</strong> ${reservation.restaurant.name}</p>
                    <p><strong>Date :</strong> ${new Date(reservation.date).toLocaleDateString('fr-FR')}</p>
                    <p><strong>Heure :</strong> ${reservation.time}</p>
                    <p><strong>Nombre de personnes :</strong> ${reservation.numberOfGuests}</p>
                </div>

                <p style="color: #666;">Si vous souhaitez annuler ou modifier votre réservation, veuillez vous connecter à votre compte BookMyTable.</p>
            </div>

            <div style="text-align: center; color: #888; font-size: 12px; margin-top: 20px;">
                <p>Cet e-mail a été envoyé automatiquement, merci de ne pas y répondre.</p>
                <p>© ${new Date().getFullYear()} BookMyTable. Tous droits réservés.</p>
            </div>
        </div>
    `;
};

// Template HTML pour l'e-mail de confirmation de commande
const getOrderConfirmationTemplate = (order) => {
    const items = order.items.map(item => `
        <tr>
            <td style="padding: 10px;">${item.menuItem.name}</td>
            <td style="padding: 10px; text-align: center;">${item.quantity}</td>
            <td style="padding: 10px; text-align: right;">${item.price.toFixed(2)}€</td>
            <td style="padding: 10px; text-align: right;">${(item.price * item.quantity).toFixed(2)}€</td>
        </tr>
    `).join('');

    const paymentMethod = order.paymentDetails?.method === 'cash' ? 'Paiement sur place' : 'PayPal';

    return `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
            <h2 style="color: #FF416C; text-align: center;">Confirmation de commande - BookMyTable</h2>
            
            <div style="background: #f8f8f8; padding: 20px; border-radius: 10px; margin: 20px 0;">
                <h3 style="color: #333;">Votre commande est confirmée !</h3>
                
                <div style="margin: 20px 0;">
                    <p><strong>Restaurant :</strong> ${order.reservation.restaurant.name}</p>
                    <p><strong>Date :</strong> ${new Date(order.reservation.date).toLocaleDateString('fr-FR')}</p>
                    <p><strong>Heure :</strong> ${order.reservation.time}</p>
                    <p><strong>Méthode de paiement :</strong> ${paymentMethod}</p>
                </div>

                <div style="margin: 20px 0;">
                    <h4 style="color: #333;">Détails de la commande</h4>
                    <table style="width: 100%; border-collapse: collapse;">
                        <thead>
                            <tr style="background: #eee;">
                                <th style="padding: 10px; text-align: left;">Article</th>
                                <th style="padding: 10px; text-align: center;">Quantité</th>
                                <th style="padding: 10px; text-align: right;">Prix unitaire</th>
                                <th style="padding: 10px; text-align: right;">Total</th>
                            </tr>
                        </thead>
                        <tbody>
                            ${items}
                        </tbody>
                        <tfoot>
                            <tr style="border-top: 2px solid #ddd;">
                                <td colspan="3" style="padding: 10px; text-align: right;"><strong>Total</strong></td>
                                <td style="padding: 10px; text-align: right;"><strong>${order.total.toFixed(2)}€</strong></td>
                            </tr>
                        </tfoot>
                    </table>
                </div>

                ${order.paymentDetails?.method === 'cash' ? `
                    <div style="background: #fff3cd; padding: 15px; border-radius: 5px; margin-top: 20px;">
                        <p style="color: #856404; margin: 0;">
                            <strong>Important :</strong> Vous avez choisi de payer sur place. 
                            Veuillez prévoir le montant exact de ${order.total.toFixed(2)}€ lors de votre venue.
                        </p>
                    </div>
                ` : ''}
            </div>

            <div style="text-align: center; color: #888; font-size: 12px; margin-top: 20px;">
                <p>Cet e-mail a été envoyé automatiquement, merci de ne pas y répondre.</p>
                <p>© ${new Date().getFullYear()} BookMyTable. Tous droits réservés.</p>
            </div>
        </div>
    `;
};

// Template HTML pour le reçu de paiement
const getPaymentReceiptTemplate = (order) => {
    const items = order.items.map(item => `
        <tr>
            <td style="padding: 10px; border-bottom: 1px solid #eee;">${item.menuItem.name}</td>
            <td style="padding: 10px; text-align: center; border-bottom: 1px solid #eee;">${item.quantity}</td>
            <td style="padding: 10px; text-align: right; border-bottom: 1px solid #eee;">${item.price.toFixed(2)}€</td>
            <td style="padding: 10px; text-align: right; border-bottom: 1px solid #eee;">${(item.price * item.quantity).toFixed(2)}€</td>
        </tr>
    `).join('');

    const paymentMethod = order.paymentDetails?.method === 'cash' ? 'Paiement sur place' : 'PayPal';
    const paymentDate = order.paymentDetails?.paymentDate ? new Date(order.paymentDetails.paymentDate).toLocaleDateString('fr-FR') : 'À payer sur place';
    const transactionId = order.paymentDetails?.transactionId || 'N/A';

    return `
        <div style="font-family: Arial, sans-serif; max-width: 800px; margin: 0 auto; padding: 20px;">
            <div style="text-align: center; margin-bottom: 30px;">
                <h1 style="color: #FF416C; margin: 0;">BookMyTable</h1>
                <p style="color: #666; margin: 5px 0;">Reçu de paiement</p>
            </div>

            <div style="background: #f8f8f8; padding: 20px; border-radius: 10px; margin: 20px 0;">
                <div style="display: flex; justify-content: space-between; margin-bottom: 20px;">
                    <div>
                        <h3 style="margin: 0; color: #333;">Restaurant</h3>
                        <p style="margin: 5px 0; color: #666;">${order.reservation.restaurant.name}</p>
                    </div>
                    <div style="text-align: right;">
                        <h3 style="margin: 0; color: #333;">Numéro de commande</h3>
                        <p style="margin: 5px 0; color: #666;">#${order._id}</p>
                    </div>
                </div>

                <div style="display: flex; justify-content: space-between; margin-bottom: 20px;">
                    <div>
                        <h3 style="margin: 0; color: #333;">Client</h3>
                        <p style="margin: 5px 0; color: #666;">${order.user.name}</p>
                        <p style="margin: 5px 0; color: #666;">${order.user.email}</p>
                    </div>
                    <div style="text-align: right;">
                        <h3 style="margin: 0; color: #333;">Date de paiement</h3>
                        <p style="margin: 5px 0; color: #666;">${paymentDate}</p>
                    </div>
                </div>

                <div style="margin: 30px 0;">
                    <h3 style="color: #333; margin-bottom: 15px;">Détails de la réservation</h3>
                    <p style="margin: 5px 0; color: #666;">Date : ${new Date(order.reservation.date).toLocaleDateString('fr-FR')}</p>
                    <p style="margin: 5px 0; color: #666;">Heure : ${order.reservation.time}</p>
                    <p style="margin: 5px 0; color: #666;">Nombre de personnes : ${order.reservation.numberOfGuests}</p>
                </div>

                <div style="margin: 30px 0;">
                    <h3 style="color: #333; margin-bottom: 15px;">Articles commandés</h3>
                    <table style="width: 100%; border-collapse: collapse;">
                        <thead>
                            <tr style="background: #eee;">
                                <th style="padding: 10px; text-align: left;">Article</th>
                                <th style="padding: 10px; text-align: center;">Quantité</th>
                                <th style="padding: 10px; text-align: right;">Prix unitaire</th>
                                <th style="padding: 10px; text-align: right;">Total</th>
                            </tr>
                        </thead>
                        <tbody>
                            ${items}
                        </tbody>
                        <tfoot>
                            <tr style="background: #f5f5f5;">
                                <td colspan="3" style="padding: 10px; text-align: right; font-weight: bold;">Total</td>
                                <td style="padding: 10px; text-align: right; font-weight: bold;">${order.total.toFixed(2)}€</td>
                            </tr>
                        </tfoot>
                    </table>
                </div>

                <div style="margin: 30px 0; padding-top: 20px; border-top: 2px solid #eee;">
                    <h3 style="color: #333; margin-bottom: 15px;">Informations de paiement</h3>
                    <p style="margin: 5px 0; color: #666;">Méthode de paiement : ${paymentMethod}</p>
                    <p style="margin: 5px 0; color: #666;">ID de transaction : ${transactionId}</p>
                </div>
            </div>

            <div style="text-align: center; margin-top: 30px; color: #888; font-size: 12px;">
                <p>Ce reçu a été généré automatiquement par BookMyTable.</p>
                <p>Pour toute question, contactez le support à support@bookmytable.com</p>
                <p>© ${new Date().getFullYear()} BookMyTable. Tous droits réservés.</p>
            </div>
        </div>
    `;
};

// Template HTML pour le reçu de paiement de livraison
const getDeliveryPaymentReceiptTemplate = (order) => {
    const items = order.items.map(item => `
        <tr>
            <td style="padding: 10px; border-bottom: 1px solid #eee;">${item.menuItem.name}</td>
            <td style="padding: 10px; text-align: center; border-bottom: 1px solid #eee;">${item.quantity}</td>
            <td style="padding: 10px; text-align: right; border-bottom: 1px solid #eee;">${item.price.toFixed(2)}€</td>
            <td style="padding: 10px; text-align: right; border-bottom: 1px solid #eee;">${(item.price * item.quantity).toFixed(2)}€</td>
        </tr>
    `).join('');

    const paymentDate = order.paymentDetails?.paymentDate ? new Date(order.paymentDetails.paymentDate).toLocaleDateString('fr-FR') : 'N/A';
    const transactionId = order.paymentDetails?.transactionId || 'N/A';

    return `
        <div style="font-family: Arial, sans-serif; max-width: 800px; margin: 0 auto; padding: 20px;">
            <div style="text-align: center; margin-bottom: 30px;">
                <h1 style="color: #FF416C; margin: 0;">BookMyTable</h1>
                <p style="color: #666; margin: 5px 0;">Reçu de paiement - Livraison</p>
            </div>

            <div style="background: #f8f8f8; padding: 20px; border-radius: 10px; margin: 20px 0;">
                <div style="display: flex; justify-content: space-between; margin-bottom: 20px;">
                    <div>
                        <h3 style="margin: 0; color: #333;">Restaurant</h3>
                        <p style="margin: 5px 0; color: #666;">${order.restaurant.name}</p>
                    </div>
                    <div style="text-align: right;">
                        <h3 style="margin: 0; color: #333;">Numéro de commande</h3>
                        <p style="margin: 5px 0; color: #666;">#${order._id}</p>
                    </div>
                </div>

                <div style="display: flex; justify-content: space-between; margin-bottom: 20px;">
                    <div>
                        <h3 style="margin: 0; color: #333;">Client</h3>
                        <p style="margin: 5px 0; color: #666;">${order.user.name}</p>
                        <p style="margin: 5px 0; color: #666;">${order.user.email}</p>
                    </div>
                    <div style="text-align: right;">
                        <h3 style="margin: 0; color: #333;">Date de paiement</h3>
                        <p style="margin: 5px 0; color: #666;">${paymentDate}</p>
                    </div>
                </div>

                <div style="margin: 30px 0;">
                    <h3 style="color: #333; margin-bottom: 15px;">Adresse de livraison</h3>
                    <p style="margin: 5px 0; color: #666;">${order.deliveryAddress.street}</p>
                    <p style="margin: 5px 0; color: #666;">${order.deliveryAddress.postalCode} ${order.deliveryAddress.city}</p>
                    ${order.deliveryAddress.additionalInfo ? `<p style="margin: 5px 0; color: #666;">${order.deliveryAddress.additionalInfo}</p>` : ''}
                    <p style="margin: 5px 0; color: #666;">Tél: ${order.phoneNumber}</p>
                </div>

                <div style="margin: 30px 0;">
                    <h3 style="color: #333; margin-bottom: 15px;">Articles commandés</h3>
                    <table style="width: 100%; border-collapse: collapse;">
                        <thead>
                            <tr style="background: #eee;">
                                <th style="padding: 10px; text-align: left;">Article</th>
                                <th style="padding: 10px; text-align: center;">Quantité</th>
                                <th style="padding: 10px; text-align: right;">Prix unitaire</th>
                                <th style="padding: 10px; text-align: right;">Total</th>
                            </tr>
                        </thead>
                        <tbody>
                            ${items}
                        </tbody>
                        <tfoot>
                            <tr style="background: #f5f5f5;">
                                <td colspan="3" style="padding: 10px; text-align: right; font-weight: bold;">Sous-total</td>
                                <td style="padding: 10px; text-align: right; font-weight: bold;">${(order.total - order.deliveryFee).toFixed(2)}€</td>
                            </tr>
                            <tr style="background: #f5f5f5;">
                                <td colspan="3" style="padding: 10px; text-align: right; font-weight: bold;">Frais de livraison</td>
                                <td style="padding: 10px; text-align: right; font-weight: bold;">${order.deliveryFee.toFixed(2)}€</td>
                            </tr>
                            <tr style="background: #f5f5f5;">
                                <td colspan="3" style="padding: 10px; text-align: right; font-weight: bold;">Total</td>
                                <td style="padding: 10px; text-align: right; font-weight: bold;">${order.total.toFixed(2)}€</td>
                            </tr>
                        </tfoot>
                    </table>
                </div>

                <div style="margin: 30px 0; padding-top: 20px; border-top: 2px solid #eee;">
                    <h3 style="color: #333; margin-bottom: 15px;">Informations de paiement</h3>
                    <p style="margin: 5px 0; color: #666;">Méthode de paiement : PayPal</p>
                    <p style="margin: 5px 0; color: #666;">Transaction ID : ${transactionId}</p>
                    <p style="margin: 5px 0; color: #666;">Date de paiement : ${paymentDate}</p>
                </div>

                <div style="margin-top: 30px; padding: 15px; background: #e8f5e9; border-radius: 5px;">
                    <p style="color: #2e7d32; margin: 0;">
                        <strong>Temps de livraison estimé :</strong> ${new Date(order.estimatedDeliveryTime).toLocaleTimeString('fr-FR')}
                    </p>
                </div>
            </div>

            <div style="text-align: center; margin-top: 30px; color: #666;">
                <p>Merci d'avoir choisi BookMyTable pour votre commande !</p>
            </div>
        </div>
    `;
};

// Template HTML pour l'email de vérification
const getVerificationEmailTemplate = (code) => {
    return `
        <div style="font-family: Arial, sans-serif; max-width: 800px; margin: 0 auto; padding: 20px;">
            <div style="text-align: center; margin-bottom: 30px;">
                <h1 style="color: #FF416C; margin: 0;">BookMyTable</h1>
                <p style="color: #666; margin: 5px 0;">Vérification de votre email</p>
            </div>

            <div style="background: #f8f8f8; padding: 20px; border-radius: 10px; margin: 20px 0;">
                <h2 style="color: #333; margin-bottom: 20px; text-align: center;">Bienvenue sur BookMyTable !</h2>
                
                <p style="color: #666; margin-bottom: 20px; text-align: center;">
                    Pour finaliser votre inscription, veuillez utiliser le code de vérification suivant :
                </p>

                <div style="background: #fff; padding: 20px; border-radius: 5px; text-align: center; margin: 20px 0;">
                    <h2 style="color: #FF416C; font-size: 32px; letter-spacing: 5px; margin: 0;">${code}</h2>
                </div>

                <p style="color: #666; margin-top: 20px; text-align: center;">
                    Ce code est valable pendant 10 minutes. Si vous n'avez pas demandé ce code, vous pouvez ignorer cet email.
                </p>
            </div>

            <div style="text-align: center; margin-top: 30px; color: #888; font-size: 12px;">
                <p>Cet email a été envoyé automatiquement par BookMyTable.</p>
                <p>Pour toute question, contactez le support à support@bookmytable.com</p>
                <p>© ${new Date().getFullYear()} BookMyTable. Tous droits réservés.</p>
            </div>
        </div>
    `;
};

// Template HTML pour l'email de bienvenue employé
const getEmployeeWelcomeEmailTemplate = (employee, restaurant, password) => {
    return `
        <div style="font-family: Arial, sans-serif; max-width: 800px; margin: 0 auto; padding: 20px;">
            <div style="text-align: center; margin-bottom: 30px;">
                <h1 style="color: #FF416C; margin: 0;">BookMyTable</h1>
                <p style="color: #666; margin: 5px 0;">Bienvenue dans l'équipe !</p>
            </div>

            <div style="background: #f8f8f8; padding: 20px; border-radius: 10px; margin: 20px 0;">
                <h2 style="color: #333; margin-bottom: 20px; text-align: center;">Félicitations ${employee.name} !</h2>
                
                <p style="color: #666; margin-bottom: 20px; text-align: center;">
                    Vous avez été ajouté(e) en tant qu'employé(e) chez <strong>${restaurant.name}</strong> sur la plateforme BookMyTable.
                </p>

                <div style="background: #fff; padding: 20px; border-radius: 10px; margin: 20px 0; border-left: 4px solid #FF416C;">
                    <h3 style="color: #333; margin-top: 0;">Vos informations de connexion :</h3>
                    <p style="color: #666; margin: 10px 0;"><strong>Email :</strong> ${employee.email}</p>
                    <p style="color: #666; margin: 10px 0;"><strong>Mot de passe temporaire :</strong> <span style="background: #f0f0f0; padding: 5px 10px; border-radius: 5px; font-family: monospace;">${password}</span></p>
                    <p style="color: #e74c3c; margin: 15px 0; font-size: 14px;">
                        ⚠️ <strong>Important :</strong> Veuillez changer votre mot de passe lors de votre première connexion pour des raisons de sécurité.
                    </p>
                </div>

                <div style="background: #e8f5e9; padding: 20px; border-radius: 10px; margin: 20px 0;">
                    <h3 style="color: #2e7d32; margin-top: 0;">Informations sur votre poste :</h3>
                    <p style="color: #2e7d32; margin: 10px 0;"><strong>Restaurant :</strong> ${restaurant.name}</p>
                    <p style="color: #2e7d32; margin: 10px 0;"><strong>Poste :</strong> ${employee.position}</p>
                    <p style="color: #2e7d32; margin: 10px 0;"><strong>Salaire horaire :</strong> ${employee.hourlyRate}€/h</p>
                    ${employee.phone ? `<p style="color: #2e7d32; margin: 10px 0;"><strong>Téléphone :</strong> ${employee.phone}</p>` : ''}
                </div>

                <div style="background: #fff3cd; padding: 20px; border-radius: 10px; margin: 20px 0;">
                    <h3 style="color: #856404; margin-top: 0;">Prochaines étapes :</h3>
                    <ol style="color: #856404; margin: 10px 0; padding-left: 20px;">
                        <li>Connectez-vous à votre compte avec vos identifiants</li>
                        <li>Changez votre mot de passe temporaire</li>
                        <li>Consultez vos horaires de travail</li>
                        <li>Familiarisez-vous avec la plateforme</li>
                    </ol>
                </div>

                <div style="text-align: center; margin: 30px 0;">
                    <a href="http://localhost:3000/login" style="background: linear-gradient(135deg, #FF416C, #FF4B2B); color: white; padding: 15px 30px; text-decoration: none; border-radius: 10px; font-weight: bold; display: inline-block;">
                        Se connecter maintenant
                    </a>
                </div>

                <p style="color: #666; margin-top: 20px; text-align: center;">
                    Si vous avez des questions, n'hésitez pas à contacter votre responsable ou le support technique.
                </p>
            </div>

            <div style="text-align: center; margin-top: 30px; color: #888; font-size: 12px;">
                <p>Cet email a été envoyé automatiquement par BookMyTable.</p>
                <p>Pour toute question, contactez le support à support@bookmytable.com</p>
                <p>© ${new Date().getFullYear()} BookMyTable. Tous droits réservés.</p>
            </div>
        </div>
    `;
};

// Fonction pour envoyer l'e-mail de confirmation de réservation
const sendConfirmationEmail = async (reservation) => {
    try {
        if (!reservation.client || !reservation.client.email) {
            console.error('Email client manquant:', reservation);
            return false;
        }

        console.log('Tentative d\'envoi d\'email à:', reservation.client.email);
        
        const transporter = await createTransporter();
        if (!transporter) {
            console.error('Impossible de créer le transporteur email');
            return false;
        }

        try {
            await transporter.verify();
            console.log('Connexion au serveur SMTP réussie');
        } catch (verifyError) {
            console.error('Erreur de connexion au serveur SMTP:', verifyError);
            return false;
        }

        const mailOptions = {
            from: `"BookMyTable" <${process.env.EMAIL_USER}>`,
            to: reservation.client.email,
            subject: 'Confirmation de votre réservation - BookMyTable',
            html: getConfirmationEmailTemplate(reservation)
        };

        console.log('Options d\'envoi:', {
            from: mailOptions.from,
            to: mailOptions.to,
            subject: mailOptions.subject
        });

        const info = await transporter.sendMail(mailOptions);
        console.log('Email envoyé avec succès:', info.messageId);
        return true;
    } catch (error) {
        console.error('Erreur détaillée lors de l\'envoi de l\'email:', {
            error: error.message,
            code: error.code,
            command: error.command,
            stack: error.stack
        });
        return false;
    }
};

// Fonction pour envoyer l'e-mail de confirmation de commande
const sendOrderConfirmationEmail = async (order) => {
    try {
        if (!order.user || !order.user.email) {
            console.error('Email utilisateur manquant:', order);
            return false;
        }

        console.log('Tentative d\'envoi d\'email de confirmation de commande à:', order.user.email);
        
        const transporter = await createTransporter();
        if (!transporter) {
            console.error('Impossible de créer le transporteur email');
            return false;
        }

        try {
            await transporter.verify();
            console.log('Connexion au serveur SMTP réussie');
        } catch (verifyError) {
            console.error('Erreur de connexion au serveur SMTP:', verifyError);
            return false;
        }

        const mailOptions = {
            from: `"BookMyTable" <${process.env.EMAIL_USER}>`,
            to: order.user.email,
            subject: 'Confirmation de votre commande - BookMyTable',
            html: getOrderConfirmationTemplate(order)
        };

        console.log('Options d\'envoi de confirmation de commande:', {
            from: mailOptions.from,
            to: mailOptions.to,
            subject: mailOptions.subject
        });

        const info = await transporter.sendMail(mailOptions);
        console.log('Email de confirmation de commande envoyé avec succès:', info.messageId);
        return true;
    } catch (error) {
        console.error('Erreur détaillée lors de l\'envoi de l\'email de commande:', {
            error: error.message,
            code: error.code,
            command: error.command,
            stack: error.stack
        });
        return false;
    }
};

// Fonction pour envoyer le reçu de paiement
const sendPaymentReceipt = async (order) => {
    try {
        if (!order.user || !order.user.email) {
            console.error('Email utilisateur manquant:', order);
            return false;
        }

        console.log('Tentative d\'envoi du reçu de paiement à:', order.user.email);
        
        const transporter = await createTransporter();
        if (!transporter) {
            console.error('Impossible de créer le transporteur email');
            return false;
        }

        try {
            await transporter.verify();
            console.log('Connexion au serveur SMTP réussie');
        } catch (verifyError) {
            console.error('Erreur de connexion au serveur SMTP:', verifyError);
            return false;
        }

        const mailOptions = {
            from: `"BookMyTable" <${process.env.EMAIL_USER}>`,
            to: order.user.email,
            subject: `Reçu de paiement - Commande #${order._id}`,
            html: getPaymentReceiptTemplate(order)
        };

        console.log('Options d\'envoi du reçu:', {
            from: mailOptions.from,
            to: mailOptions.to,
            subject: mailOptions.subject
        });

        const info = await transporter.sendMail(mailOptions);
        console.log('Reçu de paiement envoyé avec succès:', info.messageId);
        return true;
    } catch (error) {
        console.error('Erreur détaillée lors de l\'envoi du reçu:', {
            error: error.message,
            code: error.code,
            command: error.command,
            stack: error.stack
        });
        return false;
    }
};

// Fonction pour envoyer le reçu de paiement de livraison
const sendDeliveryPaymentReceipt = async (order) => {
    try {
        if (!order.user || !order.user.email) {
            console.error('Email utilisateur manquant:', order);
            return false;
        }

        console.log('Tentative d\'envoi du reçu de paiement à:', order.user.email);
        
        const transporter = await createTransporter();
        if (!transporter) {
            console.error('Impossible de créer le transporteur email');
            return false;
        }

        try {
            await transporter.verify();
            console.log('Connexion au serveur SMTP réussie');
        } catch (verifyError) {
            console.error('Erreur de connexion au serveur SMTP:', verifyError);
            return false;
        }

        const mailOptions = {
            from: `"BookMyTable" <${process.env.EMAIL_USER}>`,
            to: order.user.email,
            subject: `Confirmation de votre commande en livraison #${order._id}`,
            html: getDeliveryPaymentReceiptTemplate(order)
        };

        console.log('Options d\'envoi du reçu:', {
            from: mailOptions.from,
            to: mailOptions.to,
            subject: mailOptions.subject
        });

        const info = await transporter.sendMail(mailOptions);
        console.log('Reçu de paiement envoyé avec succès:', info.messageId);
        return true;
    } catch (error) {
        console.error('Erreur détaillée lors de l\'envoi du reçu:', {
            error: error.message,
            code: error.code,
            command: error.command,
            stack: error.stack
        });
        return false;
    }
};

// Fonction pour envoyer le code de vérification
const sendVerificationCode = async (email, code) => {
    try {
        if (!email || !code) {
            console.error('Email ou code manquant:', { email, code });
            return false;
        }

        console.log('Tentative d\'envoi du code de vérification à:', email);
        
        const transporter = await createTransporter();
        if (!transporter) {
            console.error('Impossible de créer le transporteur email');
            return false;
        }

        try {
            await transporter.verify();
            console.log('Connexion au serveur SMTP réussie');
        } catch (verifyError) {
            console.error('Erreur de connexion au serveur SMTP:', verifyError);
            return false;
        }

        const mailOptions = {
            from: `"BookMyTable" <${process.env.EMAIL_USER}>`,
            to: email,
            subject: 'Vérification de votre email - BookMyTable',
            html: getVerificationEmailTemplate(code)
        };

        console.log('Options d\'envoi du code de vérification:', {
            from: mailOptions.from,
            to: mailOptions.to,
            subject: mailOptions.subject
        });

        const info = await transporter.sendMail(mailOptions);
        console.log('Code de vérification envoyé avec succès:', info.messageId);
        return true;
    } catch (error) {
        console.error('Erreur détaillée lors de l\'envoi du code de vérification:', {
            error: error.message,
            code: error.code,
            command: error.command,
            stack: error.stack
        });
        return false;
    }
};

// Fonction pour envoyer l'email de bienvenue à un nouvel employé
const sendEmployeeWelcomeEmail = async (employee, restaurant, password) => {
    try {
        if (!employee || !employee.email) {
            console.error('Email employé manquant:', employee);
            return false;
        }

        console.log('Tentative d\'envoi d\'email de bienvenue à:', employee.email);
        
        const transporter = await createTransporter();
        if (!transporter) {
            console.error('Impossible de créer le transporteur email');
            return false;
        }

        try {
            await transporter.verify();
            console.log('Connexion au serveur SMTP réussie');
        } catch (verifyError) {
            console.error('Erreur de connexion au serveur SMTP:', verifyError);
            return false;
        }

        const mailOptions = {
            from: `"BookMyTable" <${process.env.EMAIL_USER}>`,
            to: employee.email,
            subject: `Bienvenue chez ${restaurant.name} - BookMyTable`,
            html: getEmployeeWelcomeEmailTemplate(employee, restaurant, password)
        };

        console.log('Options d\'envoi de l\'email de bienvenue:', {
            from: mailOptions.from,
            to: mailOptions.to,
            subject: mailOptions.subject
        });

        const info = await transporter.sendMail(mailOptions);
        console.log('Email de bienvenue envoyé avec succès:', info.messageId);
        return true;
    } catch (error) {
        console.error('Erreur détaillée lors de l\'envoi de l\'email de bienvenue:', {
            error: error.message,
            code: error.code,
            command: error.command,
            stack: error.stack
        });
        return false;
    }
};

module.exports = {
    sendConfirmationEmail,
    sendOrderConfirmationEmail,
    sendPaymentReceipt,
    sendDeliveryPaymentReceipt,
    sendVerificationCode,
    sendEmployeeWelcomeEmail
}; 