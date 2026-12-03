import { Component, input, output } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';

@Component({
  selector: 'app-error-panel',
  imports: [MatButtonModule],
  templateUrl: './error-panel.html',
  styleUrl: './error-panel.scss',
})
export class ErrorPanelComponent {
  readonly title = input('Unable to load panel');
  readonly message = input('An unexpected error occurred.');
  readonly retry = output<void>();
}
